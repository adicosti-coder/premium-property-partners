// wa-outbound-enqueue — pune proprietarii extrași din scraper în coada de mesaj
// inițial (marketing template) pentru Andrei pe WhatsApp.
// Admin-only (sau apel intern din automatizări cu service role / x-webhook-secret).
import { createClient } from "npm:@supabase/supabase-js@2";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { isExpressOptOut } from "../_shared/dncPolicy.ts";
import { autoOutreachBlockReason } from "../_shared/ownerOutreachEligibility.ts";
import {
  bucharestDayStartUtc, FIRST_CONTACT_SOURCES, OWNER_OUTREACH_DAILY_CAP,
} from "../_shared/ownerOutreachAutomation.ts";
import {
  WA_OWNER_OUTREACH_LANGUAGE, WA_OWNER_TWO_STEP_TEMPLATE, isIshoListing, twoStepTemplateParams,
} from "../_shared/waOwnerOutreachTemplate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/** RO phone → +40XXXXXXXXX, or null when unusable. */
function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "40" + d.slice(1);
  if (d.startsWith("7") && d.length === 9) d = "40" + d;
  // WhatsApp există doar pe mobil (+407...), nu pe numere fixe.
  return /^407\d{8}$/.test(d) ? `+${d}` : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdmin(req, corsHeaders);
  if (!auth.ok) return auth.response!;

  let body: {
    prospect_ids?: string[];
    template_name?: string;
    template_language?: string;
    limit?: number;
    priority?: number;
    dry_run?: boolean;
  } = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const templateLanguage = (body.template_language || WA_OWNER_OUTREACH_LANGUAGE).trim();
  const priority = Number.isFinite(body.priority) ? Number(body.priority) : 0;
  const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  // Candidați: prospecți cu telefon valid, care nu sunt agenții și nu sunt deja contactați.
  let query = supabase
    .from("prospect_listings")
    .select("id, title, zone, rooms, size, category, source_url, short_code, phone_normalized, contact_phone, lifecycle_status, do_not_call, do_not_call_reason, seller_type, agency_suspicion_score, owner_sentiment, prospect_type, contact_name, tags, lead_score, outreach_status, auto_blacklisted_at")
    .limit(limit);

  if (body.prospect_ids?.length) {
    query = query.in("id", body.prospect_ids.slice(0, limit));
  } else {
    query = query
      .in("lifecycle_status", ["new", "interested", "callback"])
      .order("created_at", { ascending: false });
  }

  const { data: prospects, error } = await query;
  if (error) return json({ error: error.message }, 500);

  const rows: Record<string, unknown>[] = [];
  const skipped: { id: string; reason: string }[] = [];

  // Contorul comun de prim contact: nu punem în coadă peste restul de azi
  // (trimise azi pe toate căile + deja în coadă). Worker-ul rămâne poarta
  // finală cu claim atomic; aici oprim valul de 100–200 odată.
  const dayStart = bucharestDayStartUtc(new Date()).toISOString();
  const [{ count: sentToday }, { count: pendingFirst }] = await Promise.all([
    supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
      .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["sent", "replied"]).gte("sent_at", dayStart),
    supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
      .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["pending", "sending"]),
  ]);
  let remainingToday = Math.max(0, OWNER_OUTREACH_DAILY_CAP - (sentToday ?? 0) - (pendingFirst ?? 0));
  const firstContact = {
    cap: OWNER_OUTREACH_DAILY_CAP, sent_today: sentToday ?? 0,
    pending_first_contact: pendingFirst ?? 0, remaining_today: remainingToday,
  };

  for (const p of prospects ?? []) {
    // Cerere expresă de a nu fi contactat → blocăm TOATE canalele, inclusiv WhatsApp.
    // Blocaj strict tehnic (fix/VoIP/invalid/AMD) → apelul e blocat, WhatsApp rămâne permis.
    if (p.do_not_call && isExpressOptOut(p.do_not_call_reason)) {
      skipped.push({ id: p.id, reason: "express_opt_out" });
      continue;
    }
    // Doar proprietari verificați, scor > 60, prag agenție 85 — pe toate căile.
    const block = autoOutreachBlockReason(p);
    if (block) { skipped.push({ id: p.id, reason: block }); continue; }
    if (p.auto_blacklisted_at) { skipped.push({ id: p.id, reason: "excluded" }); continue; }
    // ISHO e blocat automat din flux (decizie Adrian, 19 dec 2026).
    if (isIshoListing(p)) { skipped.push({ id: p.id, reason: "isho_blocked" }); continue; }
    if (p.outreach_status) { skipped.push({ id: p.id, reason: "already_contacted" }); continue; }
    if (remainingToday <= 0) { skipped.push({ id: p.id, reason: "daily_cap" }); continue; }


    const phone = normalizePhone(p.phone_normalized || p.contact_phone);
    if (!phone) {
      skipped.push({ id: p.id, reason: "invalid_phone" });
      continue;
    }

    // DNC / blocklist check pe phone_intelligence
    const { data: intel } = await supabase
      .from("phone_intelligence")
      .select("is_blacklisted, is_unreachable")
      .eq("phone_number", phone)
      .maybeSingle();
    if (intel?.is_blacklisted || intel?.is_unreachable) {
      skipped.push({ id: p.id, reason: intel?.is_blacklisted ? "blacklisted" : "unreachable" });
      continue;
    }


    remainingToday -= 1;
    rows.push({
      phone_normalized: phone,
      prospect_listing_id: p.id,
      // Primul contact pleacă pe pasul 1 din abordarea în 2 pași (Adrian,
      // 19 dec 2026); worker-ul recalculează parametrii la plecare.
      template_name: WA_OWNER_TWO_STEP_TEMPLATE,
      template_language: templateLanguage,
      template_params: [...twoStepTemplateParams(p)],
      status: "pending",
      priority,
      source: "scraper",
    });
  }

  if (body.dry_run) {
    return json({ ok: true, dry_run: true, would_enqueue: rows.length, skipped, first_contact: firstContact });
  }
  if (rows.length === 0) {
    return json({ ok: true, enqueued: 0, skipped, first_contact: firstContact });
  }

  // Unique partial index pe (phone_normalized) where status='pending' → ignoră duplicatele.
  const { data: inserted, error: insErr } = await supabase
    .from("wa_outbound_queue")
    .upsert(rows, { onConflict: "phone_normalized", ignoreDuplicates: true })
    .select("id, phone_normalized");

  if (insErr) {
    console.error("wa_outbound_queue insert failed:", insErr);
    return json({ error: insErr.message }, 500);
  }

  return json({
    ok: true,
    enqueued: inserted?.length ?? 0,
    candidates: rows.length,
    skipped,
    first_contact: firstContact,
  });
});
