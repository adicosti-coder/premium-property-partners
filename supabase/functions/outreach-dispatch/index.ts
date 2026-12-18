// outreach-dispatch — pune primul mesaj către un proprietar privat în coada
// WhatsApp directă Meta (`wa_outbound_queue`, sursa `owner_outreach_auto`,
// șabloanele de preluare `outreach_preluare_vanzare_v1` /
// `outreach_preluare_inchiriere_v1`, după tipul anunțului) și marchează "outreach_pending".
// Fără Make (decizie Adrian, 17 dec 2026). Doar proprietar particular
// confirmat (seller_type=privat) cu scor > 60 și anunț complet; agențiile →
// `blocked_agency` (prag 85). Apelat de triggerul trg_fire_make_outreach
// (x-cron-secret) sau de Admin (test, dry_run).
// Reguli aprobate: comutator fail-closed implicit oprit
// (`app_settings.owner_outreach_automation`), maximum 10 mesaje pe zi,
// o singură dată per proprietar (vreodată), trimitere doar 09:00–19:00
// (ora României); în afara intervalului anunțul intră în `queued` și pleacă
// la 09:05 prin jobul `wa.owner_outreach_queue_drain` (body { action: "drain_queue" }).
// Oprirea la primul răspuns o aplică worker-ul cozii (orice inbound anterior
// anulează primul contact). Nimic nu pleacă până la activarea lui Adrian.
import { createClient } from "npm:@supabase/supabase-js@2";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { toOutreachPhone, phoneVariants } from "../_shared/waPhone.ts";
import {
  automationWindowOpen, bucharestDayStartUtc, dailyCapReached, FIRST_CONTACT_SOURCES, isCompleteListing,
  isOwnerOutreachAutomationEnabled, nextAutomationSendAt, OWNER_OUTREACH_AUTO_SOURCE,
  OWNER_OUTREACH_DAILY_CAP,
} from "../_shared/ownerOutreachAutomation.ts";
import { isTestPhone } from "../_shared/testPhoneAllowlist.ts";
import { autoFirstMessageSkip, autoOutreachBlockReason, BLOCKED_AGENCY_STATUS } from "../_shared/ownerOutreachEligibility.ts";
import { rentalFirstMessage } from "../_shared/rentalIntroMessage.ts";
import { WA_OWNER_OUTREACH_LANGUAGE, ownerOutreachPreviewUrl, ownerOutreachTemplateForCategory } from "../_shared/waOwnerOutreachTemplate.ts";
import {
  ANDREI_MESSAGE_MODEL, andreiListingMessagePrompt, fallbackAndreiListingMessage,
  listingImageUrls, parseAndreiListingMessage, personalizedTemplateZone, suspiciousSurface,
  type AndreiListingMessage,
} from "../_shared/andreiListingMessage.ts";
import { fetchWithSizeCap, isUrlAllowed } from "../_shared/urlGuard.ts";
import { fetchKnowledgeFragment } from "../_shared/knowledgeBaseBenchmark.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Result = { status: number; body: Record<string, unknown> };
// deno-lint-ignore no-explicit-any
type Sb = any;

/**
 * Andrei citește anunțul și pozele (Gemini direct gratuit, maximum 4 poze)
 * și scrie observația + mesajul de continuare, cu gărzi pe cifrele aprobate
 * (`_shared/andreiListingMessage.ts`). O singură generare per anunț, cache
 * în `prospect_listings.andrei_message_*`. Orice eșec (cotă gratuită
 * epuizată, poze inaccesibile, text respins de gărzi) cade pe rezerva
 * deterministă din faptele anunțului — trimiterea nu se blochează niciodată.
 */
// deno-lint-ignore no-explicit-any
async function andreiPersonalizedMessage(sb: Sb, p: any): Promise<AndreiListingMessage> {
  if (p.andrei_message_note && p.andrei_continuation_message) {
    return {
      observation: String(p.andrei_message_note),
      continuation: String(p.andrei_continuation_message),
      fromModel: p.andrei_message_model === ANDREI_MESSAGE_MODEL,
    };
  }
  const fallback = fallbackAndreiListingMessage(p);
  let message = fallback;
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (geminiKey) {
    try {
      const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
      for (const url of listingImageUrls(p.images)) {
        if (!isUrlAllowed(url).ok) continue;
        const f = await fetchWithSizeCap(url, undefined, 4 * 1024 * 1024, {});
        if (!f.ok || !f.bytes || !(f.contentType ?? "").startsWith("image/")) continue;
        let bin = "";
        for (let i = 0; i < f.bytes.length; i += 0x8000) {
          bin += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000));
        }
        imageParts.push({ inlineData: { mimeType: f.contentType!.split(";")[0], data: btoa(bin) } });
      }
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${ANDREI_MESSAGE_MODEL}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          signal: AbortSignal.timeout(25_000),
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: andreiListingMessagePrompt(p, imageParts.length, await fetchKnowledgeFragment(sb, { zone: p.zone, rooms: p.rooms, category: p.category })) }, ...imageParts] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        },
      );
      if (resp.ok) {
        const data = await resp.json();
        const raw = (data?.candidates?.[0]?.content?.parts ?? []).map((x: any) => x.text ?? "").join("");
        message = parseAndreiListingMessage(raw) ?? fallback;
      } else {
        console.warn(`[outreach-dispatch] Andrei personalizare: Gemini ${resp.status}, folosesc rezerva deterministă`);
        await resp.body?.cancel();
      }
    } catch (e) {
      console.warn("[outreach-dispatch] Andrei personalizare eșuată, folosesc rezerva deterministă:", String(e).slice(0, 200));
    }
  }
  // Cache-ul se scrie o singură dată; eșecul scrierii nu blochează trimiterea.
  const { error } = await sb.from("prospect_listings").update({
    andrei_message_note: message.observation,
    andrei_continuation_message: message.continuation,
    andrei_message_model: message.fromModel ? ANDREI_MESSAGE_MODEL : "deterministic-fallback",
    andrei_message_generated_at: new Date().toISOString(),
  }).eq("id", p.id);
  if (error) console.warn("[outreach-dispatch] cache mesaj Andrei eșuat:", error.message);
  return message;
}

async function dispatchOne(sb: Sb, id: string, opts: { dryRun: boolean; fromQueue: boolean; auto?: boolean }): Promise<Result> {
  const { data: p, error } = await sb.from("prospect_listings")
    .select("id,title,description,location,zone,price,currency,rooms,source_url,short_code,tags,contact_name,owner_sentiment,prospect_type,lead_score,category,phone_normalized,contact_phone,seller_type,agency_suspicion_score,do_not_call,auto_blacklisted_at,lifecycle_status,outreach_status,outreach_scheduled_at,is_active,published_at,created_at,expiry_check_status,size,images,andrei_message_note,andrei_continuation_message,andrei_message_model")
    .eq("id", id).maybeSingle();
  if (error) return { status: 500, body: { error: error.message } };
  if (!p) return { status: 404, body: { error: "not_found" } };

  // Doar mobile românești (07… / +407…); fixele și VoIP nu primesc mesaj.
  const phone = toOutreachPhone(p.phone_normalized || p.contact_phone);
  const reasons: string[] = [];
  if (!phone) reasons.push("not_mobile");

  // Numărul de test al lui Adrian ocolește și excluderea de contact, și verificarea de agenție.
  // Agențiile sunt blocate complet; trimiterea pleacă doar la particular confirmat cu scor > 60.
  const block = isTestPhone(phone) ? null : autoOutreachBlockReason(p);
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
  // Trimitere declanșată de clasificarea automată: doar anunțuri proaspete (≤ 14 zile), încă pe portal.
  if (opts.auto && !isTestPhone(phone)) {
    const autoSkip = autoFirstMessageSkip(p);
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

  const skip = async (r: string[]): Promise<Result> => {
    // Un anunț din coadă care nu mai poate pleca iese din coadă, cu motivul notat.
    if (queuedRun) {
      await sb.from("prospect_listings").update({
        outreach_status: "skipped", outreach_status_at: new Date().toISOString(), outreach_error: r.join(",").slice(0, 300), outreach_scheduled_at: null,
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
    // Șablonul Meta de preluare (APPROVED, comutat la decizia lui Adrian,
    // 18 dec 2026), după tipul anunțului; {{1}} = template_zone, {{2}} = preview_url.
    // Worker-ul notează `request_template` la trimitere, ca răspunsul „DA” scris să conteze ca acord.
    template_name: ownerOutreachTemplateForCategory(p.category),
    template_language: WA_OWNER_OUTREACH_LANGUAGE,
    // {{1}} personalizat factual de Andrei (zonă + camere/mp + observația
    // din anunț și poze); la trimiterea reală observația se generează și se
    // cache-uiește înainte de inserarea în coadă.
    template_zone: personalizedTemplateZone(p, p.andrei_message_note),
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

  // Andrei citește anunțul și pozele abia aici, după toate gărziile și capul
  // zilnic, ca să nu consume cota gratuită pe anunțuri sărite sau amânate.
  const personalized = await andreiPersonalizedMessage(sb, p);
  payload.template_zone = personalizedTemplateZone(p, personalized.observation);

  const now = new Date().toISOString();
  await sb.from("prospect_listings").update({ outreach_status: "outreach_pending", outreach_status_at: now, outreach_error: null, outreach_scheduled_at: null }).eq("id", id);
  try {
    // Coada WhatsApp directă Meta; worker-ul trimite șablonul cu butoane și
    // aplică gărziile finale (agenție, DNC, răspuns anterior, deduplicare).
    const { data: queued, error: qErr } = await sb.from("wa_outbound_queue").insert({
      phone_normalized: `+${phone}`, prospect_listing_id: id,
      template_name: payload.template_name, template_language: WA_OWNER_OUTREACH_LANGUAGE,
      template_params: [payload.template_zone, payload.preview_url],
      status: "pending", priority: 5, source: OWNER_OUTREACH_AUTO_SOURCE,
    }).select("id").maybeSingle();
    if (qErr) throw new Error(qErr.message);
    return { status: 200, body: { ok: true, status: "outreach_pending", queue_id: queued?.id ?? null, template_name: payload.template_name, template_zone: payload.template_zone, personalized_by_andrei: personalized.fromModel } };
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
  if (!automationWindowOpen(new Date())) return { status: 200, body: { ok: true, skipped: "outside_window" } };
  const { data: rows, error } = await sb.from("prospect_listings")
    .select("id").eq("outreach_status", "queued").lte("outreach_scheduled_at", new Date().toISOString())
    .order("outreach_scheduled_at", { ascending: true }).limit(OWNER_OUTREACH_DAILY_CAP);
  if (error) return { status: 500, body: { error: error.message } };
  if (dryRun) return { status: 200, body: { ok: true, dry_run: true, due: rows?.length ?? 0 } };
  const started = Date.now();
  const tally = { sent: 0, skipped: 0, failed: 0 };
  for (const r of rows ?? []) {
    if (Date.now() - started > 35_000) break; // sub timeout-ul orchestratorului
    const res = await dispatchOne(sb, r.id, { dryRun: false, fromQueue: true });
    if (res.body.ok) tally.sent++; else if (res.body.skipped) tally.skipped++; else tally.failed++;
  }
  return { status: 200, body: { ok: true, ...tally } };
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
