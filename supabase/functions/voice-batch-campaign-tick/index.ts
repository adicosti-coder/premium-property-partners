// Campanie Andrei: sună pe rând DOAR prospectele fără WhatsApp (Meta 131026),
// neapelate încă (fără tag „apelat-andrei”), L–S 09:00–19:00 (Europe/Bucharest,
// fereastra aprobată), un singur apel odată, cu pauză configurabilă după
// încheierea apelului anterior. Cale paralelă aliniată (18 dec 2026): doar
// proprietari verificați, scor > 60, prag agenție 85 și capul comun de
// prim contact (WhatsApp + voce, maximum 10/zi) — vezi
// `_shared/parallelSendPolicy.ts`.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { isInternalWaNumber as isInternalNumber } from "../_shared/waInternalNumbers.ts";
import {
  commonFirstContactCapReached, parallelVoiceBlockReason, parallelVoiceWindowOpen,
} from "../_shared/parallelSendPolicy.ts";
import { bucharestDayStartUtc, FIRST_CONTACT_SOURCES } from "../_shared/ownerOutreachAutomation.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const toE164 = (p?: string | null) => {
  const d = (p ?? "").replace(/\D/g, "").replace(/^0040/, "40");
  const n = d.startsWith("40") ? d : d.startsWith("0") ? `40${d.slice(1)}` : d;
  return n ? `+${n}` : "";
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const gate = await requireInternalOrAdmin(req, cors);
  if (gate) return gate;
  const URL_ = Deno.env.get("SUPABASE_URL")!;
  const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(URL_, KEY);
  const now = new Date();

  const { data: c } = await sb.from("voice_batch_campaign").select("*").eq("id", 1).maybeSingle();
  const save = async (patch: Record<string, unknown>) =>
    sb.from("voice_batch_campaign").update({ ...patch, last_tick_at: now.toISOString(), updated_at: now.toISOString() }).eq("id", 1);
  // Coada manuală „Trimite către Andrei” rulează și când campania automată e oprită.
  const { count: queuedDue } = await sb.from("prospect_listings").select("id", { count: "exact", head: true })
    .lte("andrei_call_after", now.toISOString());
  if (!c) return json({ skipped: "no_campaign_row" });
  const queueOnly = !c.enabled;
  if (queueOnly && !queuedDue) return json({ skipped: "paused" });

  // 1. Apel în curs?
  if (c.current_session_id) {
    const { data: s } = await sb.from("voice_call_sessions").select("ended_at, status, created_at").eq("id", c.current_session_id).maybeSingle();
    const stale = s && now.getTime() - new Date(s.created_at).getTime() > 20 * 60_000;
    if (s && !s.ended_at && !stale) { await save({}); return json({ skipped: "in_call" }); }
    await save({ current_session_id: null, current_prospect_id: null, current_label: null, last_call_ended_at: s?.ended_at || now.toISOString() });
    return json({ ok: "call_finished" });
  }

  // 2. Orar L–S 09:00–19:00 (fereastra aprobată pentru prim contact)
  if (!parallelVoiceWindowOpen(now)) { await save({ last_message: "În afara orarului (L–S 09:00–19:00) — reia automat la 09:00." }); return json({ skipped: "outside_hours" }); }

  // 2b. Capul comun de prim contact: WhatsApp + voce, maximum 10/zi cumulat.
  {
    const dayStart = bucharestDayStartUtc(now).toISOString();
    const [{ count: waSentToday }, { count: voiceToday }] = await Promise.all([
      sb.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["sent", "replied"]).gte("sent_at", dayStart),
      sb.from("voice_call_sessions").select("id", { count: "exact", head: true })
        .eq("direction", "outbound").not("prospect_listing_id", "is", null).gte("created_at", dayStart),
    ]);
    if (commonFirstContactCapReached(waSentToday ?? 0, voiceToday ?? 0)) {
      await save({ last_message: `Capul comun de prim contact atins azi (${(waSentToday ?? 0) + (voiceToday ?? 0)}/10, WhatsApp + voce) — reia mâine la 09:00.` });
      return json({ skipped: "daily_cap", whatsapp_sent_today: waSentToday ?? 0, voice_calls_today: voiceToday ?? 0 });
    }
  }

  // 3. Pauză între apeluri
  if (c.last_call_ended_at && now.getTime() - new Date(c.last_call_ended_at).getTime() < c.delay_minutes * 60_000) {
    await save({ last_message: `Pauză ${c.delay_minutes} min între apeluri.` }); return json({ skipped: "delay" });
  }

  // 4. Următorul prospect: întâi 131026 (fără WhatsApp), apoi reverificarea
  //    anunțurilor „Inactiv pe sursă” — fiecare sunat o singură dată.
  const okPhone = (r: any) => { const to = toE164(r.phone_normalized || r.contact_phone); return /^\+407\d{8}$/.test(to) && !isInternalNumber(to) && !parallelVoiceBlockReason(r); };
  const { data: q } = await sb.from("wa_outbound_queue").select("prospect_listing_id").eq("status", "failed")
    .ilike("last_error", "%131026%").not("prospect_listing_id", "is", null).limit(1000);
  const ids = [...new Set((q ?? []).map((r: any) => r.prospect_listing_id))];
  let next: any = null;
  let fromQueue = false;
  // 0. Coada manuală trimisă de admin (prima prioritate, în ordinea trimiterii).
  {
    const { data: mq } = await sb.from("prospect_listings").select("id, title, contact_name, phone_normalized, contact_phone, tags, seller_type, lead_score, agency_suspicion_score, owner_sentiment, prospect_type, outreach_status, is_active, do_not_call")
      .lte("andrei_call_after", now.toISOString()).eq("do_not_call", false).eq("seller_type", "privat")
      .order("andrei_queued_at", { ascending: true }).limit(50);
    next = (mq ?? []).find((r: any) => !((r.tags as string[]) || []).includes("apelat-andrei") && okPhone(r)) ?? null;
    // Doar cele deja apelate sau cu număr invalid ies din coadă; cele
    // momentan neeligibile (scor/prag) rămân, pot deveni eligibile.
    const stale = (mq ?? []).filter((r: any) => r !== next && (((r.tags as string[]) || []).includes("apelat-andrei") || !/^\+407\d{8}$/.test(toE164(r.phone_normalized || r.contact_phone)))).map((r: any) => r.id);
    if (stale.length) await sb.from("prospect_listings").update({ andrei_call_after: null }).in("id", stale);
    if (next) fromQueue = true;
  }
  if (!next && queueOnly) { await save({}); return json({ skipped: "paused" }); }
  if (!next && ids.length) {
    const { data: rows } = await sb.from("prospect_listings").select("id, title, contact_name, phone_normalized, contact_phone, tags, seller_type, lead_score, agency_suspicion_score, owner_sentiment, prospect_type, outreach_status, is_active, do_not_call")
      .in("id", ids).eq("is_active", true).is("published_at", null).eq("do_not_call", false)
      .eq("seller_type", "privat") // SellerScan: doar proprietari privați confirmați
      .order("created_at", { ascending: true }).limit(200);
    next = (rows ?? []).find((r: any) => !((r.tags as string[]) || []).includes("apelat-andrei") && okPhone(r));
  }
  if (!next) {
    // Proprietari care n-au răspuns nici la cererea de acord, nici la memento (o singură dată).
    const { data: cn } = await sb.from("prospect_listings").select("id, title, contact_name, phone_normalized, contact_phone, tags, seller_type, lead_score, agency_suspicion_score, owner_sentiment, prospect_type, outreach_status, is_active, do_not_call")
      .contains("tags", ["consent-no-reply"]).eq("is_active", true).eq("do_not_call", false).eq("seller_type", "privat")
      .order("created_at", { ascending: true }).limit(200);
    next = (cn ?? []).find((r: any) => !((r.tags as string[]) || []).includes("apelat-andrei") && okPhone(r));
  }
  if (!next) {
    const { data: rc } = await sb.from("prospect_listings").select("id, title, contact_name, phone_normalized, contact_phone, tags, seller_type, lead_score, agency_suspicion_score, owner_sentiment, prospect_type, outreach_status, is_active, do_not_call")
      .eq("expiry_check_status", "inactiv_sursa").eq("do_not_call", false).eq("seller_type", "privat")
      .order("last_expiry_check_at", { ascending: true }).limit(200);
    next = (rc ?? []).find((r: any) => !((r.tags as string[]) || []).includes("reverificat-andrei") && okPhone(r));
  }
  if (!next) { await save({ last_message: "Nu mai sunt prospecte fără WhatsApp sau anunțuri de reverificat de sunat." }); return json({ skipped: "all_called" }); }

  const to = toE164(next.phone_normalized || next.contact_phone);
  // Scoatem din coadă înainte de apel: niciun număr nu e sunat de două ori.
  if (fromQueue) await sb.from("prospect_listings").update({ andrei_call_after: null, lifecycle_status: "calling", auto_call_triggered_at: now.toISOString() }).eq("id", next.id);
  const res = await fetch(`${URL_}/functions/v1/voice-agent-initiate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-webhook-secret": KEY, Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ toNumber: to, prospectId: next.id }),
  });
  const out = await res.json().catch(() => ({}));
  const label = next.contact_name || to;
  if (!res.ok || !out?.sessionId) {
    // Marcăm ca încercat ca să nu blocăm coada pe același număr.
    const tags = [...new Set([...((next.tags as string[]) || []), "apelat-andrei", "reverificat-andrei"])];
    await sb.from("prospect_listings").update({ tags }).eq("id", next.id);
    await save({ last_call_ended_at: now.toISOString(), last_message: `Apel nepornit către ${label}: ${out?.error || out?.skipped || res.status}` });
    return json({ error: "initiate_failed", details: out });
  }
  await save({ current_session_id: out.sessionId, current_prospect_id: next.id, current_label: label, calls_started: (c.calls_started || 0) + 1, last_message: null });
  return json({ ok: "calling", sessionId: out.sessionId });
});
