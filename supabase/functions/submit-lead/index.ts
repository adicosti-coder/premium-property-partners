import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createLeadReportToken } from "../_shared/leadReportToken.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/securityHeaders.ts";
import { beginIdempotent } from "../_shared/idempotency.ts";
import { applyRateLimit } from "../_shared/rateLimiter.ts";
import { shouldSendLegacyLeadAlert } from "../_shared/calculatorLeadFlow.ts";
import { normalizeLeadSource } from "./sourceValidation.ts";
import { z } from "https://esm.sh/zod@3.25.76";
import { OWNER_ADS_SOURCE, validOwnerAdsProperty } from "../_shared/ownerAdsPolicy.ts";

const ownerAdsRequestSchema = z.object({
  name: z.string().trim().min(2).max(80).regex(/^[^<>\r\n]+$/),
  whatsapp_number: z.string().transform(v => v.replace(/[\s().-]/g, "")).refine(v => /^(?:\+?40|0)7\d{8}$/.test(v)),
  property_type: z.literal("apartament"),
  property_area: z.number().int().min(15).max(500),
  submission_id: z.string().uuid(),
  captcha_token: z.string().min(1).max(2048),
  simulation_data: z.object({
    zone_key: z.string(), rooms: z.number().int().min(1).max(4), surface_sqm: z.number().int().min(15).max(500),
    location_mode: z.literal("local"), intent: z.literal("hotelier"), gdpr_consent: z.literal(true),
    realtrust_net_min: z.number().finite().nonnegative(), realtrust_net_max: z.number().finite().nonnegative(),
  }).passthrough().refine(validOwnerAdsProperty),
}).refine(v => v.property_area === v.simulation_data.surface_sqm);


function validateString(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  // Strip HTML tags / control chars to prevent stored XSS in admin views & emails.
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
}

function sanitizePhone(value: unknown): string {
  if (typeof value !== "string") return "pending";
  const cleaned = value.replace(/[^\d+\s()-]/g, "").trim().slice(0, 30);
  return cleaned.length >= 4 ? cleaned : "pending";
}

function isValidUrl(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return true; // optional field
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const VALID_PROPERTY_TYPES = [
  "apartament", "casa", "studio", "penthouse", "vila",
  "cerere_rapida", "Apartament", "city_of_mara",
];

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Anti-spam: max 5 lead submissions / minute / IP.

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  // Idempotency: a repeated / parallel call carrying the same
  // `x-idempotency-key` is answered from cache instead of inserting twice.
  const idem = await beginIdempotent(supabase, "submit-lead", req, corsHeaders);
  if (idem.replay) return idem.replay;

  try {
    const body = await req.json();
    if (body.source === OWNER_ADS_SOURCE) {
      const limited = applyRateLimit(req, corsHeaders, { maxRequests: 3, windowMs: 60_000 });
      if (limited) return limited;
      if (!ownerAdsRequestSchema.safeParse(body).success) return new Response(JSON.stringify({ error: "Invalid apartment management request" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const calculator = typeof body.source === "string" && body.source.startsWith("calculator_unificat");
    // Saved calculations are independent requests; no phone/time cooldown.
    if (!calculator) {
      const limited = applyRateLimit(req, corsHeaders, { maxRequests: 3, windowMs: 60_000 });
      if (limited) return limited;
    }
    const submissionId = calculator && typeof body.submission_id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.submission_id) ? body.submission_id : null;
    if (calculator && body.submission_id && !submissionId) return new Response(JSON.stringify({ error: "Invalid submission id" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    // Bind a submission ID to its exact data: knowing a UUID never grants a visitor token.
    const digestBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(body)));
    const submissionDigest = Array.from(new Uint8Array(digestBytes), b => b.toString(16).padStart(2, "0")).join("");
    const replay = async () => {
      const { data: previous } = await supabase.from("leads").select("id,submission_digest").eq("submission_id", submissionId).maybeSingle();
      if (!previous) return null;
      if (previous.submission_digest !== submissionDigest) return new Response(JSON.stringify({ error: "Submission mismatch" }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      return new Response(JSON.stringify({ success: true, leadId: previous.id, reportToken: await createLeadReportToken(previous.id) }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    };
    if (submissionId) { const cached = await replay(); if (cached) return cached; }



    // --- Validate required fields ---
    const name = validateString(body.name, 200);
    if (!name || name.length < 1) {
      return new Response(JSON.stringify({ error: "Invalid name" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const whatsappNumber = sanitizePhone(body.whatsapp_number);

    const propertyType = validateString(body.property_type, 50);
    if (!propertyType) {
      return new Response(JSON.stringify({ error: "Invalid property type" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate property area (integer, 0-10000)
    let propertyArea = 0;
    if (body.property_area !== undefined && body.property_area !== null) {
      propertyArea = parseInt(String(body.property_area), 10);
      if (isNaN(propertyArea) || propertyArea < 0 || propertyArea > 10000) {
        propertyArea = 0;
      }
    }

    // --- Optional fields with validation ---
    const source = normalizeLeadSource(body.source);
    if (source === "whatsapp_viewing") {
      const phone = whatsappNumber.replace(/[\s().-]/g, "");
      if (!/^\+407\d{8}$/.test(phone) || name.length < 2 || !body.captcha_token) {
        return new Response(JSON.stringify({ error: "Invalid viewing request" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    let calculatedNetProfit = 0;
    if (typeof body.calculated_net_profit === "number" && isFinite(body.calculated_net_profit)) {
      calculatedNetProfit = Math.round(body.calculated_net_profit);
    }

    let calculatedYearlyProfit = 0;
    if (typeof body.calculated_yearly_profit === "number" && isFinite(body.calculated_yearly_profit)) {
      calculatedYearlyProfit = Math.round(body.calculated_yearly_profit);
    }

    // Sanitize simulation_data — accept object only, limit size
    let simulationData = null;
    if (body.simulation_data && typeof body.simulation_data === "object") {
      const serialized = JSON.stringify(body.simulation_data);
      if (serialized.length <= 10000) {
        simulationData = body.simulation_data;
      }
    }

    // Validate listing URL in simulation_data
    if (simulationData?.listingUrl && !isValidUrl(simulationData.listingUrl)) {
      delete simulationData.listingUrl;
    }

    const email = body.email ? validateString(body.email, 255) : null;
    const message = body.message ? validateString(body.message, 2000) : null;

    let captchaVerified = false;
    // Submissions that trigger outbound WhatsApp/e-mail must pass Turnstile (fail-closed).
    const sendsOutbound = calculator || source === "apel_2_minute";
    if (sendsOutbound && !body.captcha_token) {
      return new Response(JSON.stringify({ error: "CAPTCHA required" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    // --- Turnstile CAPTCHA verification (if token provided) ---
    if (body.captcha_token) {
      const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
      if ((source === "whatsapp_viewing" || source === OWNER_ADS_SOURCE || sendsOutbound) && !turnstileSecret) {
        return new Response(JSON.stringify({ error: "Security verification unavailable" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (turnstileSecret) {
        const formData = new FormData();
        formData.append("secret", turnstileSecret);
        formData.append("response", body.captcha_token);

        const captchaResp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
          method: "POST",
          body: formData,
        });
        const captchaResult = await captchaResp.json();

        captchaVerified = !!captchaResult.success;
        if (!captchaResult.success) {
          return new Response(JSON.stringify({ error: "CAPTCHA verification failed" }), {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
    }

    // --- Insert lead with service role (bypasses RLS) ---
    const { data: insertedLead, error } = await supabase
      .from("leads")
      .insert({
        name,
        whatsapp_number: whatsappNumber,
        property_area: propertyArea,
        property_type: propertyType,
        calculated_net_profit: calculatedNetProfit,
        calculated_yearly_profit: calculatedYearlyProfit,
        source,
        simulation_data: simulationData,
        email,
        message,
        ...(submissionId ? { submission_id: submissionId, submission_digest: submissionDigest } : {}),
        ...(source === "whatsapp_viewing" ? { crm_status: "nou_necontactat", engagement_status: "new", simulation_data: { ...simulationData, status_label: "Nou - WhatsApp" } } : {}),
      })
      .select("id");
    // No .single(): when leads_dedupe_upsert merges into an existing lead the
    // insert returns 0 rows, and .single() would make the API roll back that merge.

    let leadId: string | null = insertedLead?.[0]?.id ?? null;
    // True when the submission was merged into an existing lead (same phone/email).
    // The caller cannot prove that contact is theirs, so it gets no id or token for it.
    let mergedIntoExisting = false;

    if (error || !leadId) {
      if (submissionId && error?.code === "23505") { const cached = await replay(); if (cached) return cached; }
      // PGRST116 = 0 rows: the leads_dedupe_upsert trigger found an existing
      // lead (same phone/email), updated it and skipped the insert. That is a
      // SUCCESS for the visitor — recover the existing lead id and continue.
      if (!error) {
        // Same number in every stored format (0723…, 723…, 40723…, +40723…, 0040723…).
        let d = whatsappNumber.replace(/\D/g, "").replace(/^00/, "");
        if (/^0\d{9}$/.test(d)) d = `40${d.slice(1)}`;
        else if (/^\d{9}$/.test(d)) d = `40${d}`;
        const national = d.startsWith("40") ? d.slice(2) : d;
        const variants = [...new Set([whatsappNumber, d, `+${d}`, `00${d}`, `0${national}`, national].filter(Boolean))];
        // Double-quote values: a bare "+" in a PostgREST filter is decoded as a space.
        const q = (v: string) => `"${v.replace(/"/g, "")}"`;
        const orParts = [
          ...variants.map((v) => `whatsapp_number.eq.${q(v)}`),
          ...(email ? [`email.ilike.${q(email.toLowerCase())}`] : []),
        ];
        if (orParts.length) {
          const { data: existing, error: lookupErr } = await supabase
            .from("leads")
            .select("id")
            .or(orParts.join(","))
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (lookupErr) console.error("dedupe lookup failed:", lookupErr);
          leadId = existing?.id ?? null;
          mergedIntoExisting = !!leadId;
        }
      }
      if (!leadId) {
        console.error("Error inserting lead:", error);
        return new Response(JSON.stringify({ error: "Failed to save lead" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // --- Mirror into prospect_listings for the Unified Pipeline (best-effort) ---
    // Only when we have a zone selected (owner ROI calculator flow).
    const rawZone = validateString(body.zone, 120);
    if (rawZone) {
      try {
        const phoneNormalized = whatsappNumber.replace(/[^\d+]/g, "");
        const areaForKey = propertyArea || 0;
        const dedupKey = `owner:${phoneNormalized}:${rawZone.toLowerCase()}:${areaForKey}`;
        const now = new Date().toISOString();

        const { error: plError } = await supabase.from("prospect_listings").insert({
          source_platform: "owner_calculator",
          source_url: `https://realtrust.ro/#calculator?utm_source=${encodeURIComponent(source)}`,
          title: `Proprietar Timișoara — ${propertyType} ${areaForKey || ""}mp`.trim(),
          zone: rawZone,
          location: `Timișoara, ${rawZone}`,
          size: areaForKey || null,
          contact_name: name,
          contact_phone: whatsappNumber,
          phone_normalized: phoneNormalized || null,
          prospect_type: "proprietar",
          lifecycle_status: "new",
          status: "new",
          dedup_key: dedupKey,
          tags: ["owner_calculator", source],
          score_breakdown: {
            calculated_net_profit: calculatedNetProfit,
            calculated_yearly_profit: calculatedYearlyProfit,
            simulation: simulationData ?? null,
            submitted_at: now,
          },
        });

        if (plError && plError.code !== "23505") {
          console.error("prospect_listings insert non-fatal error:", plError);
        }
      } catch (mirrorErr) {
        console.error("prospect_listings mirror failed:", mirrorErr);
      }
    }

    // --- Send notification (best-effort, don't block response) ---
    // Pentru calculatoare, crm-lead-sync trimite e-mailul complet o singură dată.
    // Alerta generică ar omite cifrele și ar dubla notificarea.
    if (body.send_notification !== false && shouldSendLegacyLeadAlert(source)) {
      try {
        await supabase.functions.invoke("send-lead-notification", {
          body: {
            name,
            email: email || undefined,
            whatsappNumber: whatsappNumber,
            propertyArea,
            propertyType,
            listingUrl: simulationData?.listingUrl || undefined,
            calculatedNetProfit,
            calculatedYearlyProfit,
            simulationData,
            source,
          },
        });
      } catch (emailError) {
        console.error("Failed to send lead notification:", emailError);
      }
    }

    // --- Cerere contact WhatsApp (pagina Contact): Hot Lead + alertă internă + e-mail vizitator ---
    if (source === "apel_2_minute") {
      try {
        if (!mergedIntoExisting) await supabase.from("leads").update({ lead_grade: "hot", engagement_status: "hot_lead", lead_score: 90 }).eq("id", leadId);
        await supabase.functions.invoke("send-transactional-email", {
          headers: { "x-webhook-secret": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "" },
          body: {
            templateName: "chat-lead-alert",
            idempotencyKey: `contact-callback-alert-${leadId}`,
            templateData: { source: "contact", message: String(body.message ?? "").slice(0, 500), phone: whatsappNumber, email: email || undefined, page: "/contact" },
          },
        });
        // A visitor-chosen inbox is mailed only after a verified CAPTCHA.
        if (email && captchaVerified) {
          await supabase.functions.invoke("send-transactional-email", {
            headers: { "x-webhook-secret": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "" },
            body: {
              templateName: "hot-lead-followup",
              recipientEmail: email,
              idempotencyKey: `hot-lead-followup-${leadId}`,
              templateData: { name, intro: "Am primit cererea dvs. Vă scriem pe WhatsApp în intervalul ales — fără apeluri, doar mesaje." },
            },
          });
        }
      } catch (e) {
        console.error("callback follow-up failed:", e);
      }
    }

    // Start on the server too: closing the browser after save must not lose WhatsApp.
    if (calculator && leadId && !mergedIntoExisting) {
      const work = supabase.functions.invoke("handle-lead-whatsapp", {
        headers: { "x-webhook-secret": supabaseServiceKey },
        body: { nume: name, telefon: whatsappNumber, zona: simulationData?.location ?? simulationData?.zone ?? "Timișoara", venit_estimat_min: 0, venit_estimat_max: 0, calculator_kind: simulationData?.calculator_kind ?? "unified", lead_id: leadId },
      });
      // @ts-ignore Edge runtime keeps notification work alive after the response.
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work);
      else await work;
    }
    const payload = mergedIntoExisting
      ? { success: true }
      : { success: true, leadId, reportToken: await createLeadReportToken(leadId) };
    await idem.finish(payload);

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("submit-lead error:", err);
    // Release the claim so the user can genuinely retry after a failure.
    if (idem.key) {
      try {
        await supabase
          .from("request_idempotency")
          .delete()
          .eq("scope", "submit-lead")
          .eq("key", idem.key);
      } catch { /* best effort */ }
    }
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

};

serve(handler);
