// Admin-only: sends a confirmed lead stage (called, offer sent, contract) to Meta Conversions API.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { QUALIFIED_STAGES, fbcFromFbclid, normalizeRoPhone, qualifiedEventId } from "../_shared/metaQualifiedLead.ts";

const PIXEL_ID = "2347400952761475";
const Body = z.object({
  lead_id: z.string().uuid().optional(),
  stage: z.enum(["contacted", "offer_sent", "contract"]),
  /** Test mode: synthetic person, Meta Test Event Code required, no real lead touched. */
  dry_run: z.boolean().optional().default(false),
  test_event_code: z.string().trim().min(3).max(60).optional(),
}).refine((b) => b.dry_run || !!b.lead_id, { message: "lead_id required", path: ["lead_id"] });
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const sha256 = async (v: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))).map(b => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = await requireAdmin(req, corsHeaders);
  if (!auth.ok) return auth.response!;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { lead_id, stage, dry_run, test_event_code } = parsed.data;
  const token0 = Deno.env.get("META_CAPI_ACCESS_TOKEN");
  if (dry_run) {
    if (!test_event_code) return json({ ok: false, dry_run: true, reason: "test_event_code_required" });
    if (!token0) return json({ ok: false, dry_run: true, reason: "not_configured" });
    const eventId = `qltest:${crypto.randomUUID()}`;
    const r = await fetch(`https://graph.facebook.com/v21.0/${PIXEL_ID}/events?access_token=${encodeURIComponent(token0)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ test_event_code, data: [{
        event_name: QUALIFIED_STAGES[stage], event_time: Math.floor(Date.now() / 1000), event_id: eventId,
        action_source: "system_generated", user_data: { ph: [await sha256("40700000000")] },
        custom_data: { lead_event_source: "RealTrust Admin", event_source: "crm", content_name: "test" },
      }] }),
    });
    const text = await r.text();
    let meta: unknown = null; try { meta = JSON.parse(text); } catch { meta = text.slice(0, 500); }
    await createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!).from("capi_delivery_log")
      .insert({ event_name: QUALIFIED_STAGES[stage], event_id: eventId, dry_run: true, ok: r.ok, http_status: r.status, outcome: r.ok ? "sent" : "meta_rejected", error_detail: r.ok ? null : text.slice(0, 1000) });
    return json({ ok: r.ok, dry_run: true, event_name: QUALIFIED_STAGES[stage], status: r.status, meta });
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: lead } = await sb.from("leads").select("id, name, email, whatsapp_number, created_at, simulation_data, source").eq("id", lead_id!).maybeSingle();
  if (!lead) return json({ error: "lead_not_found" }, 404);

  const eventId = qualifiedEventId(lead_id!, stage);
  const eventName = QUALIFIED_STAGES[stage];
  const log = (row: Record<string, unknown>) => sb.from("capi_delivery_log").insert({ event_name: eventName, event_id: eventId, dry_run: false, ...row });

  const token = token0;
  if (!token) { await log({ ok: false, outcome: "skipped_not_configured" }); return json({ ok: false, reason: "not_configured" }); }

  const userData: Record<string, unknown> = {};
  const phone = normalizeRoPhone(String(lead.whatsapp_number || ""));
  if (phone.length >= 8) userData.ph = [await sha256(phone)];
  if (lead.email) userData.em = [await sha256(String(lead.email).trim().toLowerCase())];
  const parts = String(lead.name || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (parts[0]) userData.fn = [await sha256(parts[0])];
  if (parts.length > 1) userData.ln = [await sha256(parts[parts.length - 1])];
  const sim = (lead.simulation_data ?? {}) as Record<string, unknown>;
  const fbc = fbcFromFbclid(sim.fbclid, lead.created_at);
  if (fbc) userData.fbc = fbc;
  if (!userData.ph && !userData.em) { await log({ ok: false, outcome: "skipped_no_identifier" }); return json({ ok: false, reason: "no_identifier" }); }

  const res = await fetch(`https://graph.facebook.com/v21.0/${PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: [{
      event_name: eventName, event_time: Math.floor(Date.now() / 1000), event_id: eventId,
      action_source: "system_generated", user_data: userData,
      custom_data: { lead_event_source: "RealTrust Admin", event_source: "crm", content_name: String(lead.source || "") },
    }] }),
  });
  const text = await res.text();
  await log({ ok: res.ok, http_status: res.status, outcome: res.ok ? "sent" : "meta_rejected", error_detail: res.ok ? null : text.slice(0, 1000) });
  return json({ ok: res.ok, event_id: eventId });
});
