// outreach-dispatch — pune primul mesaj către un proprietar privat în coada
// WhatsApp directă Meta (`wa_outbound_queue`, sursa `owner_outreach_auto`):
// pasul 1 din abordarea în 2 pași (Adrian, 19 dec 2026), șablonul
// `outreach_disponibilitate_v1` (salut fix „Bună ziua!”, vânzare/închiriere,
// zonă/complex), și marchează "outreach_pending". Pasul 2 pleacă din
// webhook, după confirmarea proprietarului, în fereastra de 24h.
// Fără Make (decizie Adrian, 17 dec 2026). Doar proprietar particular
// confirmat (seller_type=privat) cu scor > 60 și anunț complet; agențiile →
// `blocked_agency` (prag 85). Apelat de triggerul trg_fire_make_outreach
// (x-cron-secret) sau de Admin (test, dry_run).
// Reguli aprobate: comutator fail-closed implicit oprit
// (`app_settings.owner_outreach_automation`), maximum 10 mesaje pe zi,
// o singură dată per proprietar (vreodată), trimitere doar 09:00–19:00
// (ora României); în afara intervalului anunțul intră în `queued` și pleacă
// la 09:05 prin jobul `wa.owner_outreach_queue_drain` (body { action: "drain_queue" }).
// Drenarea baleiază periodic și bazinul eligibil (23 dec 2026): proprietarii
// care au ratat declanșatoarele punctuale intră singuri în coadă, în limita
// capului comun; motivul respingerii se salvează per anunț (`outreach_error`),
// fără schimbarea stării de contact. Duminica nu pleacă prim contact.
// Oprirea la primul răspuns o aplică worker-ul cozii (orice inbound anterior
// anulează primul contact). Nimic nu pleacă până la activarea lui Adrian.
import { createClient } from "npm:@supabase/supabase-js@2";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { toOutreachPhone, phoneVariants } from "../_shared/waPhone.ts";
import {
  automationDayOpen, automationWindowOpen, bucharestDayStartUtc, dailyCapReached, FIRST_CONTACT_SOURCES,
  firstContactDedupDecision,
  isCompleteListing, isOwnerOutreachAutomationEnabled, nextAutomationSendAt, OWNER_OUTREACH_AUTO_SOURCE,
  OWNER_OUTREACH_DAILY_CAP, OWNER_OUTREACH_SWEEP_LIMIT, sweepEvaluation, sweepSkipNote, sweepSkipNoteCurrent,
} from "../_shared/ownerOutreachAutomation.ts";
import { isTestPhone } from "../_shared/testPhoneAllowlist.ts";
import { autoFirstMessageSkip, autoOutreachBlockReason, BLOCKED_AGENCY_STATUS } from "../_shared/ownerOutreachEligibility.ts";
import { rentalFirstMessage } from "../_shared/rentalIntroMessage.ts";
import { WA_OWNER_OUTREACH_LANGUAGE, isIshoListing, ownerOutreachPreviewUrl, twoStepTemplateParams } from "../_shared/waOwnerOutreachTemplate.ts";
import {
  takeoverTestCohort, takeoverTestParams, takeoverTestTemplateForCategory,
} from "../_shared/ownerTakeoverTestPolicy.ts";
import { suspiciousSurface } from "../_shared/andreiListingMessage.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Result = { status: number; body: Record<string, unknown> };
// deno-lint-ignore no-explicit-any
type Sb = any;

async function dispatchOne(sb: Sb, id: string, opts: { dryRun: boolean; fromQueue: boolean; auto?: boolean }): Promise<Result> {
  const { data: p, error } = await sb.from("prospect_listings")
    .select("id,title,description,location,zone,price,currency,rooms,source_url,short_code,tags,contact_name,owner_sentiment,prospect_type,lead_score,category,phone_normalized,contact_phone,seller_type,agency_suspicion_score,do_not_call,auto_blacklisted_at,lifecycle_status,outreach_status,outreach_scheduled_at,outreach_error,is_active,published_at,created_at,expiry_check_status,size,images,andrei_message_note,andrei_continuation_message,andrei_message_model")
    .eq("id", id).maybeSingle();
  if (error) return { status: 500, body: { error: error.message } };
  if (!p) return { status: 404, body: { error: "not_found" } };

  // Doar mobile românești (07… / +407…); fixele și VoIP nu primesc mesaj.
  const phone = toOutreachPhone(p.phone_normalized || p.contact_phone);
  const reasons: string[] = [];
  if (!phone) reasons.push("not_mobile");

  // Numărul de test al lui Adrian ocolește și excluderea de contact, și verificarea de agenție.
  // Agențiile sunt blocate complet; trimiterea pleacă doar la particular confirmat cu scor > 60.
  const block = isTestPhone(phone) ? null : autoOutreachBlockReason(p, { takeoverTestCohort: true });
  if (block === "blocked_agency") {
    reasons.push("agency");
    if (!opts.dryRun && (!p.outreach_status || p.outreach_status === "queued")) {
      await sb.from("prospect_listings").update({
        outreach_status: BLOCKED_AGENCY_STATUS, outreach_status_at: new Date().toISOString(), outreach_error: "agentie", outreach_scheduled_at: null,
      }).eq("id", id);
      return { status: 200, body: { ok: false, skipped: ["agency"], status: BLOCKED_AGENCY_STATUS } };
    }
  } else if (block) reasons.push(block);
  if ((p.do_not_call || p.auto_blacklisted_at) && !isTestPhone(phone)) reasons.push("excluded");
  if (["rejected", "expired", "failed", "posted"].includes(String(p.lifecycle_status))) reasons.push("closed");
  // Trimitere automată (clasificare sau baleiere): doar anunțuri ≤ 30 de zile (regula aprobată), încă pe portal.
  if (opts.auto && !isTestPhone(phone)) {
    const autoSkip = autoFirstMessageSkip(p, new Date(), { takeoverTestCohort: true });
    if (autoSkip === "stale" || autoSkip === "inactive_on_source") reasons.push(autoSkip);
  }
  // Doar locuințe din Timiș: anunțurile din alte orașe sau terenurile nu primesc mesaj.
  const text = `${p.title ?? ""} ${p.location ?? ""} ${String(p.description ?? "").slice(0, 400)}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/bucuresti|\bsector [1-6]\b|berceni|iancului|mihai bravu|pipera|ilfov|turda|cluj|\biasi\b|brasov|constanta|\barad\b(?! *(calea|str))/.test(text)) reasons.push("out_of_area");
  if (/\bteren\b|\bterenuri\b|spatiu comercial|hala\b/.test(String(p.title ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) reasons.push("not_residential");
  const queuedRun = p.outreach_status === "queued" && opts.fromQueue;
  if (p.outreach_status && !opts.dryRun && !queuedRun) reasons.push(p.outreach_status === "queued" ? "already_queued" : "already_sent");
  // Doar anunțuri complete primesc mesajul automat (telefon, preț, suprafață, camere, zonă, fotografii).
  if (!isTestPhone(phone) && !isCompleteListing(p)) reasons.push("incomplete");
  // ISHO e blocat automat din flux (decizie Adrian, 19 dec 2026).
  if (!isTestPhone(phone) && isIshoListing(p)) reasons.push("isho_blocked");

  const skip = async (r: string[]): Promise<Result> => {
    // Un anunț din coadă care nu mai poate pleca iese din coadă, cu motivul notat.
    if (queuedRun) {
      await sb.from("prospect_listings").update({
        outreach_status: "skipped", outreach_status_at: new Date().toISOString(), outreach_error: r.join(",").slice(0, 300), outreach_scheduled_at: null,
      }).eq("id", id);
    } else if (opts.auto && !opts.dryRun && !sweepSkipNoteCurrent(p.outreach_error, r.join(","))) {
      // Motivul respingerii, salvat per anunț fără a schimba starea de contact:
      // anunțul rămâne eligibil și intră singur când motivul dispare.
      await sb.from("prospect_listings").update({
        outreach_error: sweepSkipNote(r.join(",")).slice(0, 300),
      }).eq("id", id);
    }
    return { status: 200, body: { ok: false, skipped: r } };
  };
  if (reasons.length) return skip(reasons);

  const payload = {
    id: p.id, phone: phone ?? "", title: p.title ?? "", zone: p.zone ?? "",
    price: p.price != null ? String(p.price) : "", source_url: p.source_url ?? "",
    type: p.category === "vanzare" ? "vanzare" : "inchiriere",
    listing_type: p.category === "vanzare" ? "vanzare" : "inchiriere",
    rooms: p.rooms != null ? String(p.rooms) : "",
    // Textul primului mesaj pentru închiriere (informativ, pentru Admin/dry-run).
    message: p.category === "vanzare" ? "" : rentalFirstMessage(p.rooms, p.zone),
    // Pasul 1 (Adrian, 19 dec 2026): salut fix, {{1}} vânzare/închiriere,
    // {{2}} zonă/complex curat. Worker-ul recalculează parametrii la
    // trimitere și notează `request_template`.
    // Test 14 zile: pasul 1 dublă ofertă, cohorta A/B în payload/jurnal.
    template_name: takeoverTestTemplateForCategory(p.category),
    template_language: WA_OWNER_OUTREACH_LANGUAGE,
    template_params: takeoverTestParams({
      zoneParam: twoStepTemplateParams(p)[1], rooms: p.rooms, size: p.size, price: p.price,
    }),
    template_zone: twoStepTemplateParams(p)[1],
    cohort: takeoverTestCohort(p.lead_score),
    preview_url: ownerOutreachPreviewUrl(p),
  };

  // Suprafața suspectă pentru camere (545 mp la 2 camere) nu intră în mesaj
  // (garda din andreiListingMessage), dar e semnalată pentru corectare în coadă.
  const surfaceSuspect = suspiciousSurface(p.rooms, p.size);
  const winOpen = automationWindowOpen(new Date());
  const enabled = await isOwnerOutreachAutomationEnabled(sb);
  if (opts.dryRun) {
    // Contorul comun: trimise azi pe TOATE căile de prim contact.
    const dayStartDry = bucharestDayStartUtc(new Date()).toISOString();
    const [{ count: sentTodayDry }, { count: queuedTodayDry }] = await Promise.all([
      sb.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["sent", "replied"]).gte("sent_at", dayStartDry),
      sb.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["pending", "sending"]).gte("created_at", dayStartDry),
    ]);
    return { status: 200, body: { ok: true, dry_run: true, payload, surface_suspect: surfaceSuspect, automation_enabled: enabled, window_open: winOpen, next_send_at: nextAutomationSendAt(new Date()).toISOString(),
      first_contact: { cap: OWNER_OUTREACH_DAILY_CAP, sent_today: sentTodayDry ?? 0, queued_today: queuedTodayDry ?? 0, remaining_today: Math.max(0, OWNER_OUTREACH_DAILY_CAP - (sentTodayDry ?? 0) - (queuedTodayDry ?? 0)), sources: [...FIRST_CONTACT_SOURCES] } } };
  }
  if (surfaceSuspect) console.warn(`[outreach-dispatch] ${surfaceSuspect} (anunț ${id}) — omisă din mesaj, de corectat în coadă`);
  // Comutator fail-closed: fără activarea explicită a lui Adrian nimic nu pleacă
  // (numărul lui de test rămâne calea de verificare din Admin).
  if (!enabled && !isTestPhone(phone)) return { status: 200, body: { ok: false, skipped: ["automation_disabled"] } };

  // Cheia de deduplicare phone_e164_once_ever, ÎNAINTE de coadă și de
  // fereastră: o revendicare istorică sau un rând trimis/în coadă către
  // același număr (inclusiv pe același anunț) înseamnă prim contact deja
  // făcut. Anunțul se marchează deduplicat (whatsapp_sent), ca baleierea
  // să nu îl reia automat la următorul cron sau deploy.
  if (!isTestPhone(phone)) {
    const variants = phoneVariants(phone);
    const [{ count: claims }, { count: sentOrQueued }] = await Promise.all([
      sb.from("owner_first_contact_claims")
        .select("phone_normalized", { count: "exact", head: true })
        .in("phone_normalized", variants),
      sb.from("wa_outbound_queue")
        .select("id", { count: "exact", head: true })
        .in("phone_normalized", variants)
        .in("status", ["pending", "sending", "sent", "replied"]),
    ]);
    if (firstContactDedupDecision({ claims, sentOrQueued })) {
      await sb.from("prospect_listings").update({
        outreach_status: "whatsapp_sent", outreach_status_at: new Date().toISOString(),
        outreach_error: "deduplicat: prim contact deja trimis; o dată per proprietar, vreodată",
        outreach_scheduled_at: null,
      }).eq("id", id);
      return { status: 200, body: { ok: false, skipped: ["already_contacted_owner"], deduplicated: true } };
    }
  }

  // În afara intervalului 09:00–19:00 → coadă pentru următorul 09:05.
  if (!winOpen) {
    const at = nextAutomationSendAt(new Date()).toISOString();
    await sb.from("prospect_listings").update({
      outreach_status: "queued", outreach_status_at: new Date().toISOString(), outreach_scheduled_at: at, outreach_error: null,
    }).eq("id", id);
    return { status: 200, body: { ok: true, status: "queued", scheduled_for: at } };
  }

  // O singură dată per proprietar, vreodată (orice anunț al aceluiași număr),
  // plus capul zilnic aprobat de 10 mesaje.
  const testPhone = isTestPhone(phone);
  if (!testPhone) {
    const variants = phoneVariants(phone);
    const ors = variants.flatMap((v: string) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(",");
    const [{ count: everContacted }, { count: everQueued }] = await Promise.all([
      sb.from("prospect_listings")
        .select("id", { count: "exact", head: true })
        .or(ors).neq("id", id)
        .not("outreach_status", "is", null)
        .not("outreach_status", "in", "(queued,failed,skipped,blocked_agency)"),
      sb.from("wa_outbound_queue")
        .select("id", { count: "exact", head: true })
        .in("phone_normalized", variants)
        .in("status", ["pending", "sending", "sent", "replied"])
        .neq("prospect_listing_id", id),
    ]);
    if (everContacted || everQueued) return skip(["already_contacted_owner"]);
    const dayStart = bucharestDayStartUtc(new Date()).toISOString();
    const [{ count: sentToday }, { count: queuedToday }] = await Promise.all([
      // Contorul comun numără toate căile de prim contact, nu doar automatizarea.
      sb.from("wa_outbound_queue")
        .select("id", { count: "exact", head: true })
        .in("source", [...FIRST_CONTACT_SOURCES])
        .in("status", ["sent", "replied"]).gte("sent_at", dayStart),
      sb.from("wa_outbound_queue")
        .select("id", { count: "exact", head: true })
        .in("source", [...FIRST_CONTACT_SOURCES])
        .in("status", ["pending", "sending"]).gte("created_at", dayStart),
    ]);
    if (dailyCapReached(sentToday ?? 0, queuedToday ?? 0)) {
      // Cap atins azi: anunțul rămâne în coadă pentru mâine 09:05, nu e respins.
      const at = nextAutomationSendAt(new Date()).toISOString();
      await sb.from("prospect_listings").update({
        outreach_status: "queued", outreach_status_at: new Date().toISOString(), outreach_scheduled_at: at, outreach_error: null,
      }).eq("id", id);
      return { status: 200, body: { ok: true, status: "queued", reason: "daily_cap", scheduled_for: at } };
    }
    // Numărul a scris RETRAG / Nu / S-a vândut → nu mai primește outreach pe niciun anunț.
    const { count: unsub } = await sb.from("prospect_listings")
      .select("id", { count: "exact", head: true }).or(ors).eq("outreach_status", "unsubscribed");
    if (unsub) return skip(["unsubscribed"]);
    // O dată per proprietar, vreodată: claim-ul atomic îl face worker-ul la
    // trimitere (contorul comun); aici verificăm istoricul de mai sus.
  }

  // Pasul 1 e întrebarea simplă aprobată de Adrian: fără personalizare AI
  // în primul mesaj (observația lui Andrei rămâne pentru continuare).

  const now = new Date().toISOString();
  await sb.from("prospect_listings").update({ outreach_status: "outreach_pending", outreach_status_at: now, outreach_error: null, outreach_scheduled_at: null }).eq("id", id);
  try {
    // Coada WhatsApp directă Meta; worker-ul trimite șablonul cu butoane și
    // aplică gărziile finale (agenție, DNC, răspuns anterior, deduplicare).
    const { data: queued, error: qErr } = await sb.from("wa_outbound_queue").insert({
      phone_normalized: `+${phone}`, prospect_listing_id: id,
      template_name: payload.template_name, template_language: WA_OWNER_OUTREACH_LANGUAGE,
      template_params: payload.template_params,
      status: "pending", priority: 5, source: OWNER_OUTREACH_AUTO_SOURCE,
    }).select("id").maybeSingle();
    if (qErr) throw new Error(qErr.message);
    return { status: 200, body: { ok: true, status: "outreach_pending", queue_id: queued?.id ?? null, template_name: payload.template_name, template_zone: payload.template_zone, two_step: true } };
  } catch (e) {
    await sb.from("prospect_listings").update({ outreach_status: "failed", outreach_status_at: new Date().toISOString(), outreach_error: String(e).slice(0, 300) }).eq("id", id);
    return { status: 502, body: { ok: false, error: String(e) } };
  }
}

/** Trimite anunțurile din coadă (programate pentru 09:05), în limita unui buget de timp. */
async function drainQueue(sb: Sb, dryRun: boolean): Promise<Result> {
  if (!dryRun && !await isOwnerOutreachAutomationEnabled(sb)) {
    return { status: 200, body: { ok: true, skipped: "automation_disabled" } };
  }
  if (!automationDayOpen(new Date())) return { status: 200, body: { ok: true, skipped: "sunday" } };
  if (!automationWindowOpen(new Date())) return { status: 200, body: { ok: true, skipped: "outside_window" } };
  const { data: rows, error } = await sb.from("prospect_listings")
    .select("id").eq("outreach_status", "queued").lte("outreach_scheduled_at", new Date().toISOString())
    .order("outreach_scheduled_at", { ascending: true }).limit(OWNER_OUTREACH_DAILY_CAP);
  if (error) return { status: 500, body: { error: error.message } };

  // Baleierea bazinului eligibil: proprietari verificați, compleți, niciodată
  // contactați, anunț ≤ 30 de zile — inclusiv cei confirmați manual sau
  // completați după clasificare, pe care niciun declanșator nu i-a prins.
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data: pool, error: poolError } = await sb.from("prospect_listings")
    .select("id,seller_type,lead_score,agency_suspicion_score,owner_sentiment,prospect_type,contact_name,title,tags,outreach_status,outreach_error,phone_normalized,contact_phone,is_active,lifecycle_status,expiry_check_status,do_not_call,auto_blacklisted_at,published_at,created_at,price,size,rooms,category")
    .eq("seller_type", "privat").gte("lead_score", 45)
    .is("outreach_status", null).not("phone_normalized", "is", null)
    .not("lifecycle_status", "in", "(rejected,expired,failed,posted)")
    .gte("created_at", since)
    .order("created_at", { ascending: true }).limit(OWNER_OUTREACH_SWEEP_LIMIT);
  if (poolError) return { status: 500, body: { error: poolError.message, step: "sweep" } };
  const { ready, skipped: sweepSkipped } = sweepEvaluation(pool ?? []);
  const sweep = {
    evaluated: (pool ?? []).length, ready: ready.length, sent_or_queued: 0,
    skipped: sweepSkipped.length, failed: 0,
    skip_reasons: sweepSkipped.reduce<Record<string, number>>((acc, x) => {
      acc[x.reason] = (acc[x.reason] ?? 0) + 1; return acc;
    }, {}),
  };
  if (dryRun) return { status: 200, body: { ok: true, dry_run: true, due: rows?.length ?? 0, sweep } };

  const started = Date.now();
  const tally = { sent: 0, skipped: 0, failed: 0 };
  for (const r of rows ?? []) {
    if (Date.now() - started > 35_000) break; // sub timeout-ul orchestratorului
    const res = await dispatchOne(sb, r.id, { dryRun: false, fromQueue: true, auto: true });
    if (res.body.ok) tally.sent++; else if (res.body.skipped) tally.skipped++; else tally.failed++;
  }

  // Motivul respingerii, salvat per anunț (o singură scriere când motivul se schimbă).
  const poolById = new Map((pool ?? []).map((p: { id: string }) => [p.id, p]));
  for (const x of sweepSkipped) {
    if (sweepSkipNoteCurrent(poolById.get(x.id)?.outreach_error, x.reason)) continue;
    await sb.from("prospect_listings").update({ outreach_error: sweepSkipNote(x.reason) }).eq("id", x.id);
  }

  // Doar cât mai încape azi sub capul comun de 10; restul rămâne în bazin
  // pentru baleierea următoare, nu intră în coadă peste cap.
  const dayStart = bucharestDayStartUtc(new Date()).toISOString();
  const [{ count: sentToday }, { count: queuedToday }] = await Promise.all([
    sb.from("wa_outbound_queue").select("id", { count: "exact", head: true })
      .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["sent", "replied"]).gte("sent_at", dayStart),
    sb.from("wa_outbound_queue").select("id", { count: "exact", head: true })
      .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["pending", "sending"]).gte("created_at", dayStart),
  ]);
  const remaining = Math.max(0, OWNER_OUTREACH_DAILY_CAP - (sentToday ?? 0) - (queuedToday ?? 0));
  // Respingerile din dispatch (ISHO, în afara zonei, cuvinte de agenție) nu
  // consumă capul zilnic: parcurgem eligibilii în ordine până când numărul
  // de mesaje efectiv puse în coadă atinge capul, altfel aceleași anunțuri
  // netrimisibile din frunte ar bloca proprietarii eligibili din spate.
  for (const p of ready) {
    if (sweep.sent_or_queued >= remaining) break;
    if (Date.now() - started > 35_000) break;
    const res = await dispatchOne(sb, p.id, { dryRun: false, fromQueue: false, auto: true });
    if (res.body.ok) sweep.sent_or_queued++;
    else if (res.body.skipped) sweep.skipped++;
    else sweep.failed++;
  }
  return { status: 200, body: { ok: true, ...tally, sweep: { ...sweep, remaining_before: remaining } } };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  let body: { prospect_id?: string; dry_run?: boolean; action?: string; auto?: boolean } = {};
  try { body = await req.json(); } catch { /* */ }
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (body.action === "drain_queue") {
    const res = await drainQueue(sb, !!body.dry_run);
    return json(res.body, res.status);
  }

  const id = String(body.prospect_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "prospect_id invalid" }, 400);
  const res = await dispatchOne(sb, id, { dryRun: !!body.dry_run, fromQueue: false, auto: body.auto === true });
  return json(res.body, res.status);
});

