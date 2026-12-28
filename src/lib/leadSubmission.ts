/**
 * Central lead submission helper.
 * - Validates name / email / phone (zod, client-side).
 * - Inserts into `leads`.
 * - Reports all unexpected errors via `reportError` (console + optional webhook + Sentry).
 *
 * Dedup is handled server-side by the `leads_dedupe_upsert` trigger: when a lead with the
 * same normalized phone or email already exists, the existing row is UPDATED (best score,
 * merged simulation data, new source/campaign appended to `activity_history`, marked
 * `engagement_status = 're_engaged'`) instead of inserting a duplicate row. No error is
 * raised, so the client never needs a pre-check.
 */

import { z } from "zod";
import { supabase } from "@/lib/supabaseClient";
import { reportError } from "@/lib/errorReporting";
import { formatPhoneInput, isValidWhatsAppNumber } from "@/lib/conversionTracking";

export const leadInputSchema = z.object({
  name: z.string().trim().min(2, "name_min").max(120, "name_max"),
  whatsapp_number: z
    .string()
    .trim()
    .min(1, "phone_required"),
  email: z
    .string()
    .trim()
    .email("email_invalid")
    .max(255, "email_max")
    .optional()
    .or(z.literal("")),
  property_type: z.string().trim().min(1).max(80),
  property_area: z.number().int().nonnegative().default(0),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
  source: z.string().trim().min(1).max(100),
  simulation_data: z.unknown().optional(),
  /** When true, the phone is a sentinel (e.g. "-" / "PRECALC_NO_PHONE") and skipped from phone validation. */
  allowSentinelPhone: z.boolean().optional(),
  /** Save via the submit-lead function, which returns leadId + yield-report token. */
  viaServer: z.boolean().optional(),
  captcha_token: z.string().max(2048).optional(),
  submission_id: z.string().uuid().optional(),
});

export type LeadInput = z.infer<typeof leadInputSchema>;

export type LeadSubmissionResult =
  | { ok: true; duplicate: boolean; leadId?: string; reportToken?: string }
  | { ok: false; reason: "validation"; errors: Record<string, string> }
  | { ok: false; reason: "network" | "unknown"; message: string };

const SENTINEL_PHONES = new Set(["-", "PRECALC_NO_PHONE", "0", "n/a", "N/A", ""]);

export const submitLead = async (raw: LeadInput): Promise<LeadSubmissionResult> => {

  const parsed = leadInputSchema.safeParse(raw);
  if (!parsed.success) {
    const flat = parsed.error.flatten().fieldErrors;
    const errors: Record<string, string> = {};
    for (const [k, v] of Object.entries(flat)) {
      if (v?.[0]) errors[k] = v[0];
    }
    return { ok: false, reason: "validation", errors };
  }

  const data = parsed.data;

  // Normalize at the root so every form can pass a local Romanian number
  // (07…) without pre-formatting; sentinel phones stay untouched.
  const rawPhone = data.whatsapp_number.trim();
  const isSentinel = Boolean(data.allowSentinelPhone) && SENTINEL_PHONES.has(rawPhone);
  const phone = isSentinel ? rawPhone : formatPhoneInput(rawPhone);
  if (!isSentinel && !isValidWhatsAppNumber(phone)) {
    return { ok: false, reason: "validation", errors: { whatsapp_number: "phone_invalid" } };
  }

  if (data.viaServer) {
    try {
      const { data: res, error } = await supabase.functions.invoke("submit-lead", {
        body: {
          name: data.name,
          whatsapp_number: phone.replace(/\s/g, ""),
          email: data.email || null,
          message: data.message || null,
          property_type: data.property_type,
          property_area: data.property_area ?? 0,
          source: data.source,
          simulation_data: data.simulation_data ?? null,
          ...(data.submission_id ? { submission_id: data.submission_id } : {}),
          ...(data.captcha_token ? { captcha_token: data.captcha_token } : {}),
        },
      });
      if (error) {
        reportError(error, { scope: `form:lead:${data.source}` });
        return { ok: false, reason: "network", message: error.message };
      }
      const r = (res ?? {}) as { success?: boolean; leadId?: string; reportToken?: string };
      if (r.success !== true) return { ok: false, reason: "network", message: "Lead save was not confirmed" };
      // A repeat contact is merged into the existing lead server-side; the visitor
      // then gets no id or report token for that stored lead.
      return { ok: true, duplicate: !r.leadId, leadId: r.leadId, reportToken: r.reportToken };
    } catch (err) {
      reportError(err, { scope: `form:lead:${data.source}` });
      return { ok: false, reason: "unknown", message: (err as Error)?.message ?? "unknown" };
    }
  }

  try {
    const { error } = await supabase.from("leads").insert({
      name: data.name,
      whatsapp_number: phone.replace(/\s/g, ""),
      email: data.email || null,
      message: data.message || null,
      property_type: data.property_type,
      property_area: data.property_area ?? 0,
      source: data.source,
      simulation_data: (data.simulation_data ?? null) as never,
    });

    if (error) {
      // Legacy safety net: older deployments raised 23505 on duplicates.
      if (error.code === "23505" || /duplicate_lead/i.test(error.message)) {
        return { ok: true, duplicate: true };
      }

      reportError(error, {
        scope: `form:lead:${data.source}`,
        meta: { code: error.code, hint: error.hint },
      });
      return { ok: false, reason: "network", message: error.message };
    }

    return { ok: true, duplicate: false };
  } catch (err) {
    reportError(err, { scope: `form:lead:${data.source}` });
    return { ok: false, reason: "unknown", message: (err as Error)?.message ?? "unknown" };
  }
};
