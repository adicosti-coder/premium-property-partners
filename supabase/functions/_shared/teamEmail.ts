// Shared team-email sender with a verified-sender fallback and a DB fallback.
//
// Why: only `realtrust.ro` is DNS-verified in Resend. Any other sender domain
// (e.g. the delegated notify.realtrust.ro subdomain, which Resend does not know)
// is rejected with a 403 "domain is not verified". We therefore:
//   1. try RESEND_FROM, but only when it uses the verified domain,
//   2. on a "domain is not verified" 403, retry once from info@realtrust.ro,
//   3. if the send still fails, persist the notification in
//      `public.admin_email_failures` so it shows up in /admin/lead-dashboard.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchWithRetry } from "./fetchRetry.ts";

/** The only sender domain verified in Resend. */
export const VERIFIED_SENDER_DOMAIN = "realtrust.ro";

/** Always-deliverable sender on the verified domain. */
export const RESEND_TEST_FROM = `RealTrust <info@${VERIFIED_SENDER_DOMAIN}>`;

/**
 * RESEND_FROM is only honoured when it sits on the verified domain; otherwise
 * every send would 403 before the fallback ever gets a chance.
 */
/** Adresa oficială e info@realtrust.ro — orice alt local-part e normalizat. */
const DISALLOWED_LOCAL_PARTS = new Set([
  "noreply", "no-reply", "alerts", "contact", "office", "hello",
]);

export function resolveSender(raw?: string | null): string {
  const value = (raw ?? "").trim();
  const match = value.match(/<?(([^\s<>@]+)@([^\s<>]+))>?$/);
  if (!match) return RESEND_TEST_FROM;
  const localPart = match[2].toLowerCase();
  const domain = match[3].toLowerCase();
  if (domain !== VERIFIED_SENDER_DOMAIN) return RESEND_TEST_FROM;
  if (DISALLOWED_LOCAL_PARTS.has(localPart)) return RESEND_TEST_FROM;
  return value;
}


export interface TeamEmailInput {
  to: string;
  subject: string;
  html: string;
  leadId?: string | null;
  contractId?: string | null;
  source?: string;
  idempotencyKey?: string;
}

export interface TeamEmailResult {
  sent: boolean;
  from?: string;
  status?: number;
  error?: string;
  /** true when the notification was stored for the admin dashboard instead. */
  storedFallback?: boolean;
  messageId?: string;
}

const isUnverifiedDomain = (status: number, body: string) =>
  status === 403 && /not verified/i.test(body || "");

export async function sendTeamEmail(
  input: TeamEmailInput,
  admin?: SupabaseClient | null,
): Promise<TeamEmailResult> {
  const key = Deno.env.get("RESEND_API_KEY");
  const primaryFrom = resolveSender(Deno.env.get("RESEND_FROM"));

  const store = async (error: string, status?: number, sender?: string) => {
    if (!admin) return false;
    try {
      await admin.from("admin_email_failures").insert({
        lead_id: input.leadId ?? null,
        contract_id: input.contractId ?? null,
        recipient: input.to,
        sender: sender ?? primaryFrom,
        subject: input.subject.slice(0, 300),
        html_body: input.html.slice(0, 20000),
        error_message: error.slice(0, 500),
        http_status: status ?? null,
        source: input.source ?? "unknown",
      });
      return true;
    } catch (err) {
      console.error("admin_email_failures insert failed:", (err as Error)?.message);
      return false;
    }
  };

  if (!key) {
    const storedFallback = await store("RESEND_API_KEY not configured");
    return { sent: false, error: "RESEND_API_KEY not configured", storedFallback };
  }

  // 429 = limită pe secundă (Resend: 10/s): reîncercarea așteaptă peste o
  // secundă (1200 ms, apoi 2400 ms), nu ~500 ms în aceeași fereastră.
  const attempt = async (from: string) =>
    await fetchWithRetry(
      "https://api.resend.com/emails",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}) },
        body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html }),
      },
      { label: `team-email(${input.source ?? "generic"})`, maxAttempts: 3, baseDelayMs: 1200 },
    );

  let res = await attempt(primaryFrom);
  let usedFrom = primaryFrom;

  // Domain not verified yet → retry once from the always-verified test sender.
  if (!res.ok && isUnverifiedDomain(res.status, res.body) && primaryFrom !== RESEND_TEST_FROM) {
    console.warn(`[team-email] ${primaryFrom} rejected (unverified domain) — retrying via ${RESEND_TEST_FROM}`);
    res = await attempt(RESEND_TEST_FROM);
    usedFrom = RESEND_TEST_FROM;
  }

  if (res.ok) {
    const parsed = JSON.parse(res.body || "{}");
    return { sent: true, from: usedFrom, status: res.status, messageId: parsed.id };
  }

  const error = `Resend ${res.status || "network"}: ${(res.body || res.error || "").slice(0, 300)}`;
  const storedFallback = await store(error, res.status, usedFrom);
  return { sent: false, from: usedFrom, status: res.status, error, storedFallback };
}
