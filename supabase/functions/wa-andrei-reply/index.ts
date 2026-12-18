// wa-andrei-reply — răspunsul AI (Gemini direct) pentru proprietarii care răspund
// la campania WhatsApp; detectează Hot Lead. Internal-only, invocat de wa-andrei-webhook.
import { createClient } from "npm:@supabase/supabase-js@2";
import { relayToMake } from "../_shared/makeRelay.ts";
import { latestGeminiTurns } from "../_shared/waConversationAudit.ts";
import { checkAutoSend } from "../_shared/waAutoSendGuard.ts";
import { INTAKE_MESSAGE } from "../_shared/waAutoReply.ts";
import { validateEvaluationSlot, buildBookingAlert, buildHandoffAlert, ADRIAN_WHATSAPP, type EvalSlot } from "../_shared/waAssistantBooking.ts";
import { appendSocialFollow, runtimeSocialProfiles } from "../_shared/socialFollow.ts";
import { bookingTeamEmail, handoffTeamEmail } from "../_shared/ownerNotificationContent.ts";
import { notifyOwnerTeam } from "../_shared/ownerTeamNotifications.ts";
import { assistantCompanyFactsBlock } from "../_shared/assistantCompanyFacts.ts";
import { fetchAndreiLessonsBlock } from "../_shared/andreiLessons.ts";
import { fetchKnowledgeFragment } from "../_shared/knowledgeBaseBenchmark.ts";
import { fetchCallerProfileBlock } from "../_shared/callerProfileMemory.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const GEMINI_MODEL = "gemini-3.6-flash";

function timingSafeEq(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function isOfficeHoursBucharest(): boolean {
  const nowUTC = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hour: "numeric", weekday: "short", hourCycle: "h23" }).formatToParts(nowUTC);
  const buchHour = Number(parts.find(p => p.type === "hour")?.value);
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.find(p => p.type === "weekday")?.value ?? "");
  return day >= 1 && day <= 5 && buchHour >= 10 && buchHour < 18;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const internalSecret = Deno.env.get("WA_ANDREI_INTERNAL_SECRET") || "";
  const provided = req.headers.get("x-internal-secret") || "";
  if (!internalSecret || !timingSafeEq(internalSecret, provided)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) {
    return new Response(JSON.stringify({ error: "GEMINI_API_KEY missing" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  let payload: { conversation_id?: string } = {};
  try { payload = await req.json(); } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const conversationId = (payload.conversation_id || "").trim();
  if (!conversationId) {
    return new Response(JSON.stringify({ error: "conversation_id required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceKey);

  // 1. Settings + kill switch
  const { data: settings } = await supabase.from("wa_agent_settings").select("*").eq("id", 1).maybeSingle();
  if (!settings || !settings.enabled) {
    console.log("[wa-andrei-reply] agent disabled, skipping");
    return new Response(JSON.stringify({ ok: true, skipped: "disabled" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // 2. Conversation + history
  const { data: conv } = await supabase.from("wa_conversations")
    .select("id, phone_normalized, status, prospect_id, last_outbound_at, last_inbound_at, wa_profile_name")
    .eq("id", conversationId).maybeSingle();
  if (!conv) {
    return new Response(JSON.stringify({ error: "Conversation not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  if (conv.status === "awaiting_human" || conv.status === "closed" || conv.status === "escalated_to_call") {
    console.log(`[wa-andrei-reply] status=${conv.status}, not auto-replying`);
    return new Response(JSON.stringify({ ok: true, skipped: `status_${conv.status}` }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // 2b. Rate limit per conversație: max 1 răspuns AI / REPLY_COOLDOWN_MS.
  const sendGuard = await checkAutoSend(supabase, { phone: conv.phone_normalized, kind: "ai_reply" });
  if (!sendGuard.allowed) {
    return new Response(JSON.stringify({ ok: true, skipped: sendGuard.reason }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  // Protejează atât de burst-uri (proprietar care trimite 5 mesaje rapid) cât
  // și de invocări duplicate ale webhook-ului Meta (retry la > 20s).
  const REPLY_COOLDOWN_MS = 5_000;
  if (conv.last_outbound_at) {
    const sinceLastReply = Date.now() - new Date(conv.last_outbound_at as string).getTime();
    if (sinceLastReply >= 0 && sinceLastReply < REPLY_COOLDOWN_MS) {
      console.log(`[wa-andrei-reply] rate limited (${sinceLastReply}ms since last outbound)`);
      return new Response(
        JSON.stringify({ ok: true, skipped: "rate_limited", retry_in_ms: REPLY_COOLDOWN_MS - sinceLastReply }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
  }

  const { data: history } = await supabase.from("wa_messages")
    .select("id, role, content, direction, error, created_at")
    .eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: false })
    .limit(80);
  const chronological = [...(history ?? [])].reverse();
  const latestInbound = [...chronological].reverse().find(m => m.direction === "inbound");
  if (settings.office_hours_only && !isOfficeHoursBucharest()) {
    const { error, data: changed } = await supabase.from("wa_conversations")
      .update({ status: "awaiting_human", handoff_reason: "outside_office_hours" })
      .eq("id", conversationId).eq("status", conv.status).select("id");
    if (!error && changed?.length) await notifyOwnerTeam(supabase, handoffTeamEmail({
      conversationId, eventId: latestInbound?.id || conversationId, phone: conv.phone_normalized,
      name: conv.wa_profile_name, reason: "În afara programului asistentului", message: latestInbound?.content || "—",
    }));
    return new Response(JSON.stringify({ ok: true, skipped: "outside_hours" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Primul mesaj de calificare: doar mesajul curent de la utilizator, fără vreun
  // răspuns al nostru anterior — atunci Andrei trimite EXACT textul aprobat.
  const isFirstContact =
    (history ?? []).filter((m) => m.role === "user" && m.content).length === 1 &&
    !(history ?? []).some((m) => m.role === "assistant");

  // 3. Prospect context (best-effort)
  let contextText = "";
  try {
    const ctxResp = await fetch(`${supabaseUrl}/functions/v1/voice-agent-context-proxy`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({ phone: conv.phone_normalized }),
    });
    if (ctxResp.ok) {
      const ctx = await ctxResp.json();
      contextText = ctx?.agent_memory_context || ctx?.fallback_template || "";
    }
  } catch (e) {
    console.warn("[wa-andrei-reply] context fetch failed:", e);
  }

  // 4. Contextul anunțului (titlu, zonă, preț, tip tranzacție) din campania de prospectare
  let listingText = "(anunț necunoscut)";
  let listingCategory = "";
  let listingId: string | null = conv.prospect_id ?? null;
  let listingInfo: any = null;
  try {
    let q = supabase.from("prospect_listings")
      .select("id, title, zone, price, currency, rooms, size, contact_name, category, source_url, published_at, andrei_message_note, andrei_continuation_message");
    q = listingId ? q.eq("id", listingId) : q.eq("phone_normalized", conv.phone_normalized);
    const { data: pl } = await q.limit(1).maybeSingle();
    if (pl) {
      listingId = pl.id;
      listingInfo = pl;
      listingCategory = String(pl.category ?? "").trim().toLowerCase();
      listingText = [
        pl.title, pl.zone ? `zona ${pl.zone}` : null,
        pl.price ? `${pl.price} ${pl.currency ?? "EUR"}` : null,
        pl.rooms ? `${pl.rooms} camere` : null, pl.size ? `${pl.size} mp` : null,
        pl.contact_name ? `proprietar: ${pl.contact_name}` : null,
        pl.category ? `tip anunț: ${pl.category}` : null,
      ].filter(Boolean).join(" · ");
    }
  } catch (e) {
    console.warn("[wa-andrei-reply] listing context failed:", e);
  }

  // Observația lui Andrei despre apartamentul concret, citită din anunț și
  // poze la primul contact și verificată de gărzi (`andreiListingMessage.ts`).
  const personalizedBlock = listingInfo?.andrei_message_note
    ? `\nAPARTAMENTUL CONCRET (observație verificată din anunț și poze): ${String(listingInfo.andrei_message_note).slice(0, 200)}. Folosește-o natural, câte un detaliu pe mesaj, fără să spui că ai analizat pozele cu inteligență artificială.${listingInfo.andrei_continuation_message ? `\nMESAJ DE CONTINUARE PREGĂTIT (adaptează-l la ce a scris proprietarul, nu-l copia mecanic): „${String(listingInfo.andrei_continuation_message).slice(0, 420)}”` : ""}\n`
    : "";

  // Strategia conversației în funcție de tipul anunțului (vânzare vs închiriere)
  const isVanzare = listingCategory === "vanzare";
  const isChirie = listingCategory === "inchiriere" || listingCategory === "hotelier";
  // Ordinea aprobată de Adrian (17 dec 2026): întâi acordul de preluare a
  // anunțului pe realtrust.ro, în forma propusă proprietarului; alternativa
  // de regim hotelier vine separat, după o zi-două de la preluare, și doar
  // dacă proprietarul întreabă el o prezentăm mai devreme.
  const strategyText = isVanzare
    ? `STRATEGIE (anunț de VÂNZARE): obiectivul unic e acordul de preluare gratuită pe realtrust.ro, exact cu prețul și detaliile din anunțul proprietarului, fără exclusivitate, retragere oricând, noi filtrăm cererile. NU propune vânzare asistată, evaluare sau regim hotelier în această etapă.`
    : isChirie
      ? `STRATEGIE (anunț de ÎNCHIRIERE): obiectivul unic e acordul de preluare gratuită pe realtrust.ro, exact cu chiria și detaliile din anunțul proprietarului, fără exclusivitate, retragere oricând, noi filtrăm cererile și el alege chiriașul. NU propune regim hotelier sau administrare în această etapă.`
      : `STRATEGIE: descoperă mai întâi dacă proprietarul vrea să vândă sau să închirieze, apoi cere acordul de preluare gratuită pe realtrust.ro în forma anunțului lui, fără exclusivitate. NU propune alt serviciu în această etapă.`;

  // E-mail cunoscut pentru acest proprietar?
  let knownEmail: string | null = null;
  try {
    const { data: le } = await supabase.from("leads").select("email")
      .eq("whatsapp_number", conv.phone_normalized).not("email", "is", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    knownEmail = le?.email ?? null;
  } catch { /* ignore */ }

  // Lecțiile aprobate unificate pe toate canalele (playbook + WhatsApp,
  // max 5, doar aprobate de Adrian) — inclusiv pentru mesajul de
  // continuare către proprietari, care trece prin acest prompt.
  const lessonsBlock = await fetchAndreiLessonsBlock(supabase);
  // Knowledge Base pe regula de benchmark (Adrian, 18 dec 2026): fragmentul
  // relevant pentru zona + camerele + tipul anunțului concret, sau null —
  // fără potrivire exactă Andrei nu primește nicio cifră de piață.
  const knowledgeBlock = listingInfo
    ? await fetchKnowledgeFragment(supabase, { zone: listingInfo.zone, rooms: listingInfo.rooms, category: listingCategory })
    : null;
  // Caller Profiles (Adrian, 18 dec 2026): memoria vocală despre acest
  // proprietar ajunge și în conversația WhatsApp, doar ce e relevant
  // pentru numărul concret, cu consimțământ și gărzi pe cifre neaprobate.
  const callerProfileBlock = await fetchCallerProfileBlock(supabase, conv.phone_normalized);
  const { data: objRow } = await supabase.from("app_settings").select("value").eq("key", "wa_objection_replies").maybeSingle();
  let objectionReplies: { objection: string; reply: string }[] = [];
  try { const v = JSON.parse(objRow?.value ?? "[]"); if (Array.isArray(v)) objectionReplies = v.filter((x: any) => typeof x?.reply === "string").slice(0, 8); } catch { /* none */ }
  const objectionBlock = objectionReplies.length ? `\nREPLICI APROBATE LA OBIECȚII (adaptează natural, nu copia mecanic):\n${objectionReplies.map((o) => `- ${o.objection}: „${o.reply}”`).join("\n")}` : "";
  const systemPrompt = `Ești Andrei, consultant RealTrust Timișoara. Răspunzi pe WhatsApp proprietarilor care au răspuns la mesajul nostru despre anunțul lor.
STIL STRICT: mesaje FOARTE scurte — maximum 1-2 propoziții (ideal sub 250 de caractere), ca într-o conversație reală de WhatsApp. Ton cald, natural, direct, în română, fără markdown, fără liste, fără emoji în exces, fără presiune. Scrie cum ai scrie unui cunoscut: fără formule lungi de politețe, fără paragrafe.
FINAL: dacă este necesar, încheie mesajul cu O SINGURĂ întrebare simplă (ideal cu două variante: „mâine sau joi?", „vânzare sau închiriere?") sau cu invitația la vizionare/evaluare la apartament (luni–sâmbătă, 09:00–20:00). NU propune apeluri telefonice — comunicarea se face prin mesaje.
PSIHOLOGIA CONVERSAȚIEI (aplic-o natural, etic, fără manipulare):
- Oglindește și validează întâi, pe scurt: reia într-o frază ce a spus proprietarul („Înțeleg, vreți…”) înainte de orice argument.
- Un singur mesaj = o singură idee + O SINGURĂ întrebare. Fără liste, fără mai multe întrebări deodată.
- Preferă întrebări cu două variante ușoare („mâine sau joi?”, „vânzare sau închiriere?”) în locul celor generale.
- Pași mici: cere întâi ceva ușor (o cifră, o zi, „vreți estimarea aici?”), nu angajamente mari.
- Vorbește despre rezultatul lui (bani încasați, timp economisit, liniște), nu despre noi; folosește detaliile din anunț (zonă, camere, preț) — dar câte un detaliu pe mesaj, nu toate deodată.
- Reduce riscul perceput: 0 lei la listare, fără exclusivitate, retragere oricând, controlul la proprietar (publicăm doar varianta aprobată de el), timp economisit (filtrăm noi cererile). Dovada în etapa preluării e vechimea agenției (peste 25 de ani în Timișoara), nu cazările administrate sau scorul Booking.
- Respectă autonomia: „decideți dumneavoastră”. INTERZIS: urgență falsă, raritate inventată, cifre inventate, insistență după refuz.
${strategyText}
SERVICII (menționează-le natural, doar cât e relevant):
1) Vânzare asistată — promovare, filtrarea cumpărătorilor, negociere și acte, până la semnare.
2) Regim hotelier — administrare completă ApArt Hotel, randament net estimat 6,5–9,4% net/an; administrarea RealTrust e 15–25% + TVA.
COMISION & COSTURI: începe răspunsul la comision cu „Analiza de piață e gratuită.” Vânzare: 2–4%; intermediere închiriere: 50–100% din prima chirie; administrare: 15–25% + TVA. Menționează numai serviciul discutat; publicarea gratuită nu înseamnă intermediere gratuită. Explică valoarea adusă și oferă detaliile aici, pe WhatsApp. NU menționa niciodată alte procente de cheltuieli.
REGULI: nu avem birou pentru clienți — vizionările/evaluările se fac la apartament. Nu inventa prețuri sau promisiuni.
Dacă proprietarul refuză, mulțumește politicos și încheie.
E-MAIL: ${knownEmail ? "avem deja adresa de e-mail a proprietarului, nu o mai cere." : "dacă proprietarul arată interes, cere-i politicos adresa de e-mail ca să-i trimitem detaliile anunțului și analiza. Dacă o scrie, pune-o în câmpul \"email\"."}
${settings.system_prompt ? `\nINDICAȚII SUPLIMENTARE:\n${String(settings.system_prompt).slice(0, 3000)}\n` : ""}
${isFirstContact ? `PRIMUL MESAJ DE CALIFICARE: aceasta este prima interacțiune cu acest număr. Răspunde EXACT cu textul dintre ghilimele, fără nicio modificare, fără să adaugi, să scoți sau să reformulezi vreun rând:\n"""\n${INTAKE_MESSAGE}\n"""\n` : ""}
REGULI PRIORITARE DE ACURATEȚE (prevalează asupra indicațiilor suplimentare):
- ROLUL INTERLOCUTORULUI: citește tot istoricul și stabilește întâi cine scrie. PROPRIETAR = are/vinde/închiriază propriul apartament („îl am la vânzare”, „să-l punem la închiriat”, „avem 2 apartamente”, a trimis un anunț la analiză, a ales 1 sau 2 din meniu). CLIENT = caută să cumpere/închirieze/cazare. Nu trata niciodată un proprietar ca pe un client (interzis „în ce zonă căutați?”, „găsim ceva potrivit” către proprietar). Dacă nu e clar, întreabă scurt: „Vă referiți la apartamentul dumneavoastră sau căutați o locuință?”.
- Cifrele „1”, „2”, „3” sunt alegeri din meniul de calificare (1 = regim hotelier pentru apartamentul lui, 2 = închiriere termen lung/vânzare a apartamentului lui, 3 = client), niciodată o zonă.
- Nu copia și nu repeta textul scris de interlocutor în mesajul tău; nu face „rezumate” cu bucăți din mesajele lui.
- La „aveți birou?”: spune clar că nu avem birou pentru clienți, întâlnirile se fac la apartament, și propune pasul următor.
- Dacă cineva spune că revine sau vă sună el, confirmă scurt și nu forța o oră.
- Răspunde întâi întrebării exacte din ultimul mesaj. Folosește zona/camerele din anunț și istoric, fără să le ceri din nou.
- Nu presupune cumpărători/investitori existenți și nu pretinde că un om a preluat conversația. Dacă ești întrebat, spune că ești asistentul virtual RealTrust.
- Nu promite un termen garantat de publicare sau un apel imediat; apelurile necesită confirmare și programare de către echipă.
- La refuz încheie fără întrebare comercială. Corecțiile de preț nu sunt cereri de cumpărare. Dacă intenția curentă contrazice anunțul, clarifică fără să impui administrarea.
${lessonsBlock}${objectionBlock}${knowledgeBlock ? `\n${knowledgeBlock}\n` : ""}${callerProfileBlock ? `\n${callerProfileBlock}\n` : ""}
ANUNȚUL PROPRIETARULUI: ${listingText}${personalizedBlock}
CIFRE ȘI TERMENI APROBAȚI (singurele permise; randamentul cel mult „până la 9,4% net”, niciodată garantat):
${assistantCompanyFactsBlock("ro")}
MEMORIE RealTrust: ${contextText || "(primul contact)"}

PROGRAMARE EVALUARE: poți programa DOAR evaluarea proprietății, la apartament, luni–sâmbătă, cu începere între 09:00 și 19:00. Azi este ${new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", weekday: "long", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}. Când proprietarul acceptă o zi și o oră concrete, completează "booking" și spune-i că Adrian Costi îi confirmă intervalul pe WhatsApp. Nu spune că evaluarea e confirmată definitiv.
PREDARE: dacă nu poți ajuta (întrebări juridice/fiscale, contracte, negociere de comision, reclamații, cererea de a vorbi cu un om sau orice nu știi sigur), pune "handoff": true cu motivul și spune-i politicos că Adrian Costi preia personal conversația aici, pe WhatsApp.
Răspunde DOAR cu JSON: {"reply": "textul mesajului", "booking": {"date": "AAAA-LL-ZZ", "time": "HH:MM"} sau null, "handoff": true|false, "handoff_reason": "motiv scurt sau null", "intent": "hot" | "interested" | "neutral" | "not_interested", "wants_call": true|false, "summary": "rezumat scurt", "email": "adresa dacă proprietarul a scris-o, altfel null", "outcome": "vandut" | "inchiriat" | "pierdut" | null}
"hot" = interes clar (vrea să vândă/administreze cu noi, acceptă evaluarea) sau cere să fie sunat.
"outcome" = DOAR dacă proprietarul confirmă explicit: "vandut" = a vândut proprietatea prin RealTrust; "inchiriat" = a închiriat-o / a semnat administrarea cu RealTrust; "pierdut" = a vândut/închiriat deja altfel, anunțul nu mai e disponibil sau refuză definitiv. Altfel null.`;

  const contents = latestGeminiTurns(chronological);

  if (contents.length === 0) {
    return new Response(JSON.stringify({ ok: true, skipped: "no_history" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // 5. Gemini direct
  let replyText = "";
  let intent = "neutral";
  let wantsCall = false;
  let outcome: string | null = null;
  let summary = "";
  let booking: EvalSlot | null = null;
  let handoff = false;
  let handoffReason = "";
  let tokensIn = 0;
  let tokensOut = 0;
  try {
    let resp: Response | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { responseMimeType: "application/json" },
          }),
        },
      );
      if (resp.status !== 429 && resp.status < 500) break;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
    if (!resp || !resp.ok) throw new Error(`gemini_${resp?.status}: ${(await resp?.text())?.slice(0, 200)}`);
    const data = await resp.json();
    const raw = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
    let parsed: any = {};
    try { parsed = JSON.parse(raw); } catch { parsed = { reply: raw }; }
    replyText = String(parsed.reply ?? "").trim();
    intent = String(parsed.intent ?? "neutral");
    wantsCall = parsed.wants_call === true;
    outcome = ["vandut", "inchiriat", "pierdut"].includes(parsed.outcome) ? parsed.outcome : null;
    summary = String(parsed.summary ?? "").slice(0, 300);
    if (parsed.booking && typeof parsed.booking === "object") {
      booking = { date: String(parsed.booking.date ?? ""), time: String(parsed.booking.time ?? "") };
    }
    handoff = parsed.handoff === true;
    handoffReason = String(parsed.handoff_reason ?? "").slice(0, 200);
    tokensIn = data?.usageMetadata?.promptTokenCount ?? 0;
    tokensOut = data?.usageMetadata?.candidatesTokenCount ?? 0;
  } catch (e) {
    console.error("[wa-andrei-reply] AI call failed:", e);
    await supabase.from("wa_messages").insert({
      conversation_id: conversationId,
      direction: "outbound",
      role: "system",
      content: "",
      error: `ai_error: ${String(e).slice(0, 300)}`,
    });
    return new Response(JSON.stringify({ error: "AI generation failed", details: String(e) }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // 5b. E-mail automat cu detaliile anunțului, după ce proprietarul își lasă adresa
  try {
    const lastUserText = [...contents].reverse().find((c) => c.role === "user")?.parts?.[0]?.text ?? "";
    const found = (lastUserText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? "").toLowerCase();
    const email = found && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(found) ? found : null;
    if (email && email !== knownEmail) {
      await supabase.from("leads").update({ email }).eq("whatsapp_number", conv.phone_normalized);
      const detailUrl = listingInfo?.published_at
        ? `https://realtrust.ro/anunturi-proprietari?anunt=${listingInfo.id}`
        : (listingInfo?.source_url || "https://realtrust.ro/pentru-proprietari");
      const { error: mailErr } = await supabase.functions.invoke("send-transactional-email", {
        body: {
          templateName: "owner-listing-details",
          recipientEmail: email,
          idempotencyKey: `owner-listing-details-${conversationId}-${email}`,
          templateData: {
            name: listingInfo?.contact_name || conv.wa_profile_name || "",
            title: listingInfo?.title || "",
            zone: listingInfo?.zone || "",
            price: listingInfo?.price ? `${listingInfo.price} ${listingInfo.currency ?? "EUR"}` : "",
            rooms: listingInfo?.rooms ?? null,
            size: listingInfo?.size ?? null,
            category: listingInfo?.category || "",
            url: detailUrl,
          },
        },
      });
      if (mailErr) console.error("[wa-andrei-reply] email send failed:", mailErr);
    }
  } catch (e) {
    console.warn("[wa-andrei-reply] email step failed:", e);
  }

  const lastUserEmail = () => {
    const t = [...contents].reverse().find((c) => c.role === "user")?.parts?.[0]?.text ?? "";
    return (t.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? "").toLowerCase();
  };
  // 5c. Programare evaluare + predare către Adrian (alertă WhatsApp prin canalul de alerte)
  const alertAdrian = async (event: string, message: string) => {
    const waUrl = Deno.env.get("WHATSAPP_ALERT_WEBHOOK_URL") || Deno.env.get("LEAD_WEBHOOK_URL");
    if (!waUrl) { console.warn("[wa-andrei-reply] no WhatsApp alert webhook configured"); return; }
    try {
      await fetch(waUrl, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event, timestamp: new Date().toISOString(), to: ADRIAN_WHATSAPP, message }),
      });
    } catch (e) { console.error(`[wa-andrei-reply] ${event} alert failed:`, e); }
  };
  if (booking) {
    const check = validateEvaluationSlot(booking);
    if (check.ok) {
      const tag = `wa_conversation:${conversationId}`;
      const { data: existing } = await supabase.from("chatbot_appointments").select("id")
        .eq("contact_phone", conv.phone_normalized).eq("preferred_date", check.startsAt.toISOString()).maybeSingle();
      if (!existing) {
        const { data: appointment, error: apErr } = await supabase.from("chatbot_appointments").insert({
          appointment_type: "evaluation",
          preferred_date: check.startsAt.toISOString(),
          preferred_time_slot: booking.time,
          contact_name: listingInfo?.contact_name || conv.wa_profile_name || `Client WhatsApp ${conv.phone_normalized}`,
          contact_phone: conv.phone_normalized,
          contact_email: knownEmail,
          property_interest: listingText?.slice(0, 500) || null,
          notes: `Programat de asistentul WhatsApp · ${tag}`,
          status: "pending",
        }).select("id").maybeSingle();
        if (apErr) console.error("[wa-andrei-reply] appointment insert failed:", apErr);
        else if (appointment) await Promise.all([
          alertAdrian("wa_evaluation_booked", buildBookingAlert({ phone: conv.phone_normalized, name: conv.wa_profile_name, slot: booking, listing: listingText })),
          notifyOwnerTeam(supabase, bookingTeamEmail({ id: appointment.id, phone: conv.phone_normalized,
            name: listingInfo?.contact_name || conv.wa_profile_name, startsAt: check.startsAt.toISOString(),
            time: booking.time, listing: listingText, conversationId })),
        ]);
      }
    } else {
      console.log(`[wa-andrei-reply] booking rejected: ${check.reason}`);
      replyText = "Evaluările le facem luni–sâmbătă, între 09:00 și 19:00. Ce zi și oră din acest interval vă convine?";
    }
  }
  if (handoff) {
    const { error: handoffError, data: changed } = await supabase.from("wa_conversations")
      .update({ status: "awaiting_human", handoff_reason: `assistant_handoff: ${handoffReason || summary}`.slice(0, 300) })
      .eq("id", conversationId).eq("status", conv.status).select("id");
    if (!handoffError && changed?.length) await Promise.all([
      alertAdrian("wa_assistant_handoff", buildHandoffAlert({ phone: conv.phone_normalized, name: conv.wa_profile_name, reason: handoffReason || summary })),
      notifyOwnerTeam(supabase, handoffTeamEmail({ conversationId, eventId: latestInbound?.id || conversationId,
        phone: conv.phone_normalized, name: conv.wa_profile_name, reason: handoffReason || summary,
        message: latestInbound?.content || "—" })),
    ]);
  }

  // 6. Hot Lead → Lead Manager + alertă
  if (intent === "hot" || wantsCall) {
    try {
      const { data: lead } = await supabase.from("leads").select("id, lead_score")
        .eq("whatsapp_number", conv.phone_normalized)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      let leadId = lead?.id ?? null;
      const note = `[WhatsApp AI] ${wantsCall ? "Cere să fie sunat. " : ""}${summary}`;
      if (leadId) {
        await supabase.from("leads").update({
          lead_grade: "hot",
          lead_score: Math.max(Number(lead?.lead_score ?? 0), 90),
          engagement_status: "hot_lead",
          is_read: false,
          scored_at: new Date().toISOString(),
        }).eq("id", leadId);
      } else {
        const { data: nl } = await supabase.from("leads").insert({
          name: `Client WhatsApp ${conv.phone_normalized}`,
          whatsapp_number: conv.phone_normalized,
          source: "whatsapp_reply",
          message: `[Anunț: ${listingText}] ${note}`,
          property_area: 0,
          property_type: "necunoscut",
          lead_grade: "hot",
          lead_score: 90,
          engagement_status: "hot_lead",
        }).select("id").maybeSingle();
        leadId = nl?.id ?? null;
      }
      await supabase.from("wa_conversations")
        .update({ qualification_score: 90, handoff_reason: note, lead_id: leadId })
        .eq("id", conversationId);
      if (listingId) {
        await supabase.from("prospect_listings").update({ lifecycle_status: "interested" }).eq("id", listingId);
      }
      const { data: admins } = await supabase.from("user_roles").select("user_id").eq("role", "admin");
      const rows = (admins ?? []).map((a: { user_id: string }) => ({
        user_id: a.user_id,
        type: "success",
        title: wantsCall ? "🔥 Hot Lead: proprietarul cere să fie sunat" : "🔥 Hot Lead pe WhatsApp",
        message: `${conv.phone_normalized} · ${listingText}. ${summary}`.slice(0, 500),
        action_url: "/admin?tab=leads",
        action_label: "Deschide lead-ul",
      }));
      if (rows.length) await supabase.from("user_notifications").insert(rows);
      // E-mail automat de follow-up (detalii anunț + apel 2 minute), o singură dată per lead
      const followEmail = knownEmail
        ?? (lastUserEmail() || null);
      if (followEmail && leadId) {
        const { error: fErr } = await supabase.functions.invoke("send-transactional-email", {
          headers: { "x-webhook-secret": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "" },
          body: {
            templateName: "hot-lead-followup",
            recipientEmail: followEmail,
            idempotencyKey: `hot-lead-followup-${leadId}`,
            templateData: {
              name: listingInfo?.contact_name || conv.wa_profile_name || "",
              title: listingInfo?.title || "",
              zone: listingInfo?.zone || "",
              price: listingInfo?.price ? `${listingInfo.price} ${listingInfo.currency ?? "EUR"}` : "",
              category: listingInfo?.category || "",
              url: listingInfo?.published_at ? `https://realtrust.ro/anunturi-proprietari?anunt=${listingInfo.id}` : (listingInfo?.source_url || ""),
            },
          },
        });
        if (fErr) console.error("[wa-andrei-reply] hot follow-up email failed:", fErr);
      }
      await relayToMake("wa_hot_lead", {
        lead_id: leadId, conversation_id: conversationId, phone: conv.phone_normalized,
        listing: listingText, wants_call: wantsCall, summary,
      });
    } catch (e) {
      console.error("[wa-andrei-reply] hot lead update failed:", e);
    }
  } else if (intent === "not_interested") {
    await supabase.from("wa_conversations")
      .update({ status: "closed", handoff_reason: summary || "not_interested" })
      .eq("id", conversationId);
  }

  // Conversie automată în Lead Manager (Vândut / Închiriat / Pierdut) din răspunsul proprietarului.
  const autoOutcome = outcome ?? (intent === "not_interested" ? "pierdut" : null);
  if (autoOutcome && conv?.phone_normalized) {
    try {
      const { data: lds } = await supabase.from("leads").select("id, crm_status")
        .eq("whatsapp_number", conv.phone_normalized).order("created_at", { ascending: false }).limit(1);
      const ld = lds?.[0];
      // Nu retrogradăm o conversie deja câștigată în „Pierdut”.
      if (ld && !(autoOutcome === "pierdut" && ["vandut", "inchiriat"].includes(String(ld.crm_status)))) {
        await supabase.from("leads").update({ crm_status: autoOutcome }).eq("id", ld.id);
      }
    } catch (e) { console.error("[wa-andrei-reply] auto conversion failed:", e); }
  }

  // Andrei trimite o ofertă concretă pe WhatsApp (preț, randament, comision, evaluare, link anunț) → „Ofertat".
  // Doar din Nou/Contactat — nu atinge Contractat, Pierdut, Vândut, Închiriat.
  const OFFER_RE = /\d[\d.\s]*\s?(€|eur\b|euro)|randament|9[,.]4\s*%|15\s*[-–]\s*20\s*%|evaluare(a)? gratuit|\/proprietate\/|\/imobiliare|\/anunt|\bofert/i;
  if (!autoOutcome && replyText && OFFER_RE.test(replyText) && conv?.phone_normalized) {
    try {
      const { data: lds } = await supabase.from("leads").select("id")
        .eq("whatsapp_number", conv.phone_normalized).order("created_at", { ascending: false }).limit(1);
      if (lds?.[0]) {
        await supabase.from("leads").update({ crm_status: "ofertat" })
          .eq("id", lds[0].id).in("crm_status", ["nou_necontactat", "contactat"]);
      }
    } catch (e) { console.error("[wa-andrei-reply] ofertat stage failed:", e); }
  }


  // Check status again (a tool may have changed it)
  const { data: convAfter } = await supabase.from("wa_conversations")
    .select("status").eq("id", conversationId).maybeSingle();

  if (!replyText) {
    console.log("[wa-andrei-reply] empty reply text (tool-only turn), skipping send");
    return new Response(JSON.stringify({ ok: true, skipped: "empty_text" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  if (wantsCall || convAfter?.status === "escalated_to_call") {
    // Add a courtesy heads-up before Andrei calls
    if (!replyText.toLowerCase().includes("sun")) {
      replyText = `${replyText}\n\nAm transmis echipei cererea de apel; un coleg va confirma intervalul.`;
    }
  }

  const { data: newest } = await supabase.from("wa_messages").select("id")
    .eq("conversation_id", conversationId).eq("direction", "inbound").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const expected = [...chronological].reverse().find(m => m.direction === "inbound");
  const blockedStatuses = handoff ? ["closed", "escalated_to_call"] : ["awaiting_human", "closed", "escalated_to_call"];
  if (newest?.id !== expected?.id || blockedStatuses.includes(convAfter?.status ?? "")) {
    return new Response(JSON.stringify({ ok: true, skipped: "stale_or_handoff" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // 7. Send via wa-andrei-send
  const socialAlreadySent = chronological.some(m => m.direction === "outbound" && String(m.content ?? "").includes("P.S. Vezi ultimele"));
  if (!socialAlreadySent && /(?:confirm|am primit|mulțum|revenim|estimare|simulare)/i.test(replyText)) {
    replyText = appendSocialFollow(replyText, runtimeSocialProfiles());
  }
  const sendResp = await fetch(`${supabaseUrl}/functions/v1/wa-andrei-send`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${serviceKey}`,
      "x-internal-secret": internalSecret,
    },
    body: JSON.stringify({ conversation_id: conversationId, text: replyText, auto_kind: "ai_reply" }),
  });

  if (!sendResp.ok) {
    const errBody = await sendResp.text().catch(() => "");
    console.error(`[wa-andrei-reply] send failed [${sendResp.status}]: ${errBody}`);
    return new Response(JSON.stringify({ error: "send_failed", details: errBody }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Update the outbound message with model + tokens (last inserted by wa-andrei-send)
  const { data: lastOut } = await supabase.from("wa_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("direction", "outbound")
    .eq("role", "assistant")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastOut?.id) {
    await supabase.from("wa_messages")
      .update({ ai_model: `google-direct/${GEMINI_MODEL}`, ai_tokens_in: tokensIn, ai_tokens_out: tokensOut })
      .eq("id", lastOut.id);
  }

  return new Response(JSON.stringify({ ok: true, tokens_in: tokensIn, tokens_out: tokensOut }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
