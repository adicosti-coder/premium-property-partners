// make-agent-bridge — puntea între automatizarea Make.com și WhatsApp.
//
// Acțiuni:
//  - action: "agent_reply"  → Make trimite răspunsul agentului, noi îl livrăm pe
//    WhatsApp către prospect (conversație completă, în același thread).
//  - action: "relay_lead"   → butonul din Admin: trimite lead-ul către agent prin
//    Make și, ca backup, poate trimite direct mesajul WhatsApp către prospect.
//  - action: "client_inbound" → DEZACTIVAT (24 dec 2026): webhook-ul Meta e
//    sursa unică a mesajelor primite; duplicatul prin Make răspundea fără
//    clasificarea doi pași.
// Ieșirile către prospect (agent_reply, property_offer, relay_lead) trec prin
// poarta comună `checkAutoSend` înainte de trimitere/relay.
//
// Acces: apel intern (x-cron-secret / service role), Admin JWT, sau Make cu
// header x-make-secret === MAKE_INBOUND_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkAutoSend } from "../_shared/waAutoSendGuard.ts";
import { makeBridgeDisposition } from "../_shared/waExitGuard.ts";
import { WA_PHONE_NUMBER_ID, WA_API_VERSION, waToken } from "../_shared/waConfig.ts";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { relayToMake } from "../_shared/makeRelay.ts";
import { preferredIntroTemplate } from "../_shared/waPreferredTemplate.ts";
import { isInternalWaNumber } from "../_shared/waInternalNumbers.ts";
import { phoneVariants, conversationOfferRecipient } from "../_shared/waPhone.ts";

/**
 * Apartamentul discutat cu clientul, dacă nu e trimis explicit `property_id`:
 * îl luăm din ultimul pas de tranzacție al conversației, ca prețul din mesajele
 * automate să fie exact prețul din anunț, nu o valoare fixă.
 */
async function lastConversationPropertyId(
  supabase: any,
  conversationId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("wa_transaction_events")
    .select("property_id")
    .eq("conversation_id", conversationId)
    .not("property_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.property_id as string) ?? null;
}


// Răspunsuri la butoanele rapide din primul mesaj (șablonul premium):
// „Vanzare asistata”, „Administrare hoteliera”, „Nu, mulțumesc”.
const stripDiacritics = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();


import { notifyAgentOffer } from "../_shared/waAgentNotify.ts";
import { propertyFinanceBlock } from "../_shared/waAutoReply.ts";
import { notifyClientOfferEmail } from "../_shared/waClientOfferEmail.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-cron-secret, x-make-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function timingSafeEq(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** +40 7xx xxx xxx din diverse formate. Returnează null dacă nu e mobil RO valid. */
function normalizeRoMobile(raw: string): string | null {
  const digits = (raw || "").replace(/[^\d]/g, "");
  let d = digits;
  if (d.startsWith("0040")) d = d.slice(4);
  else if (d.startsWith("40")) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  if (!/^7\d{8}$/.test(d)) return null;
  return `+40${d}`;
}

async function sendToMeta(payload: Record<string, unknown>) {
  const token = waToken();
  if (!token) return { ok: false, status: 500, error: "missing_meta_token", body: {} as any };
  const resp = await fetch(
    `https://graph.facebook.com/${WA_API_VERSION}/${WA_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  const body = await resp.json().catch(() => ({}));
  return {
    ok: resp.ok,
    status: resp.status,
    error: resp.ok ? null : (body?.error?.message ?? `http_${resp.status}`),
    body,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const makeSecret = Deno.env.get("MAKE_INBOUND_SECRET") || "";
  const providedMake = req.headers.get("x-make-secret") || "";
  const fromMake = !!makeSecret && timingSafeEq(makeSecret, providedMake);

  if (!fromMake) {
    const denied = await requireInternalOrAdmin(req, corsHeaders);
    if (denied) return denied;
  }

  let body: {
    action?: string;
    phone?: string;
    message?: string;
    lead_id?: string;
    prospect_listing_id?: string;
    also_whatsapp?: boolean;
    // Fereastra de 24h închisă: Make poate cere explicit trimiterea șablonului
    // aprobat, ca prospectul să primească totuși un mesaj (niciodată implicit).
    allow_template?: boolean;
    template_name?: string;
    template_language?: string;
    zone?: string;
    profile_name?: string;
    wa_message_id?: string;
    property_id?: string;
    conversation_id?: string;
    // Pasul de tranzacție trimite implicit și mesajul cu pașii următori.
    skip_followup?: boolean;
    // Runda de negociere (1 = oferta inițială, 4 = încheierea tranzacției).
    round?: number;
  } = {};
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

  let action = (body.action || "agent_reply").trim();

  // client_inbound dezactivat: nu salvăm, nu răspundem automat, nu scriem
  // DNC din duplicatul Make — mesajul primit intră o singură dată, prin
  // webhook-ul Meta, cu clasificarea doi pași.
  if (makeBridgeDisposition(action) === "disabled") {
    return json({
      ok: false,
      skipped: true,
      error: "client_inbound_disabled",
      note: "webhook-ul Meta este sursa unică a mesajelor primite",
    }, 410);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // ------------------------------------------------------------- property_offer
  // Pasul de tranzacție: apartamentul ales de client. Construim mesajul cu
  // anunțul din baza de date, îl trimitem pe WhatsApp prin fluxul agent_reply
  // și înregistrăm tranzacția (dashboard + Make).
  type OfferProp = {
    id: string;
    name: string;
    slug: string | null;
    rooms: number | null;
    size: number | null;
    location: string | null;
    price: number | null;
    url: string;
  };
  let offerProp: OfferProp | null = null;

  if (action === "property_offer") {
    const propertyId = (body.property_id || "").trim();
    if (!propertyId) return json({ error: "property_id_required" }, 400);
    const { data: prop, error: propErr } = await supabase
      .from("properties")
      .select("id, name, slug, rooms, size, location, capital_necesar, price_per_sqm")
      .eq("id", propertyId)
      .maybeSingle();
    if (propErr) return json({ error: "property_lookup_failed", details: propErr.message }, 500);
    if (!prop) return json({ error: "property_not_found" }, 404);

    const price = Number(prop.capital_necesar) ||
      (prop.price_per_sqm && prop.size ? Math.round(Number(prop.price_per_sqm) * Number(prop.size)) : 0);
    const url = `https://realtrust.ro/proprietate/${prop.slug}`;
    offerProp = {
      id: prop.id as string,
      name: prop.name as string,
      slug: (prop.slug as string) ?? null,
      rooms: (prop.rooms as number) ?? null,
      size: (prop.size as number) ?? null,
      location: (prop.location as string) ?? null,
      price: price || null,
      url,
    };

    const details = [
      prop.rooms ? `${prop.rooms} camere` : null,
      prop.size ? `${prop.size} m²` : null,
      prop.location || null,
    ].filter(Boolean).join(" · ");

    body.message = (body.message || "").trim() || [
      `Apartamentul ales: ${prop.name}`,
      details || null,
      price ? `Preț: ${price.toLocaleString("ro-RO")} €` : null,
      "",
      `Detalii complete și poze: ${url}`,
      "Dacă doriți, vă pregătim actele și programăm vizionarea.",
    ].filter((l) => l !== null).join("\n");

    action = "agent_reply";
  }

  /** Înregistrează pasul de tranzacție și îl anunță în Make. */
  const logOffer = async (opts: {
    conversationId?: string;
    waMsgId?: string | null;
    ok: boolean;
    status: string;
    error?: string | null;
    agentId?: string | null;
  }) => {
    if (!offerProp) return;
    const phone = normalizeRoMobile(body.phone || "") || (body.phone || "");
    await supabase.from("wa_transaction_events").insert({
      conversation_id: opts.conversationId ?? null,
      agent_id: opts.agentId ?? null,
      phone_normalized: phone,
      property_id: offerProp.id,
      property_name: offerProp.name,
      property_slug: offerProp.slug,
      property_url: offerProp.url,
      price: offerProp.price,
      event: opts.ok ? "offer_sent" : "offer_failed",
      status: opts.status,
      wa_message_id: opts.waMsgId ?? null,
      error: opts.error ? String(opts.error).slice(0, 500) : null,
      source: fromMake ? "make" : "admin",
      payload: { rooms: offerProp.rooms, size: offerProp.size, location: offerProp.location },
    });
    await relayToMake("wa_property_offer", {
      phone,
      property: offerProp,
      status: opts.status,
      delivered: opts.ok,
      conversation_id: opts.conversationId ?? null,
      agent_id: opts.agentId ?? null,
      wa_message_id: opts.waMsgId ?? null,
      error: opts.error ?? null,
    });
    await notifyAgentOffer(supabase, {
      conversation_id: opts.conversationId ?? null,
      phone,
      step: "offer_sent",
      property_name: offerProp.name,
      property_url: offerProp.url,
      price: offerProp.price,
      message: body.message ?? null,
      delivered: opts.ok,
      error: opts.error ?? null,
    });
    if (opts.ok && opts.conversationId) {
      await notifyClientOfferEmail(supabase, {
        phone,
        conversation_id: opts.conversationId,
        property: offerProp,
        step: "offer_sent",
      });
    }
  };


  /**
   * După apartamentul ales, discuția continuă singură: trimitem imediat pașii
   * următori (ofertă, vizionare, negociere, acte) ca mesaj separat în același
   * thread, îl salvăm ca pas de tranzacție și îl anunțăm în Make.
   */
  const sendOfferFollowup = async (
    conversationId: string,
    phone: string,
    agentId: string | null,
  ) => {
    if (!offerProp) return null;
    // Mesaj-pereche după ofertă: DNC/refuzul/garda doi pași se reverifică
    // (doar ritmul 1/24h e sărit, oferta tocmai a plecat verificată).
    const followupGuard = await checkAutoSend(supabase, {
      phone, conversationId, kind: "offer_followup", pairedFollowup: true,
    });
    if (!followupGuard.allowed) {
      console.log(`[make-bridge] offer_followup blocked reason=${followupGuard.reason}`);
      return null;
    }
    const text = [
      `Pașii următori pentru ${offerProp.name}:`,
      "1) Ofertă — vă trimitem prețul final, Property Management-ul și costurile de achiziție.",
      "2) Vizionare — stabilim ziua și ora care vă convine.",
      "3) Negociere — transmitem oferta dvs. proprietarului și revenim cu decizia.",
      "4) Acte — antecontract, plată și programare la notar.",
      "",
      offerProp.price
        ? `Preț de pornire: ${Number(offerProp.price).toLocaleString("ro-RO")} €. Cu ce sumă doriți să intrăm în negociere?`
        : "Cu ce sumă doriți să intrăm în negociere?",
      `Anunțul complet: ${offerProp.url}`,
      "",
      propertyFinanceBlock(offerProp),
    ].join("\n");

    const sent = await sendToMeta({
      messaging_product: "whatsapp",
      to: phone.replace(/^\+/, ""),
      type: "text",
      text: { preview_url: false, body: text },
    });
    const msgId = sent.body?.messages?.[0]?.id ?? null;

    await supabase.from("wa_messages").insert({
      conversation_id: conversationId,
      wa_message_id: msgId,
      direction: "outbound",
      role: "assistant",
      content: text,
      tool_call: { auto_reply: "offer_followup" },
      error: sent.ok ? null : String(sent.error).slice(0, 500),
    });

    await supabase.from("wa_transaction_events").insert({
      conversation_id: conversationId,
      agent_id: agentId,
      phone_normalized: phone,
      property_id: offerProp.id,
      property_name: offerProp.name,
      property_slug: offerProp.slug,
      property_url: offerProp.url,
      price: offerProp.price,
      event: "offer_followup",
      status: sent.ok ? "sent" : "failed",
      wa_message_id: msgId,
      error: sent.ok ? null : String(sent.error).slice(0, 500),
      source: fromMake ? "make" : "admin",
      payload: { step: "oferta_negociere" },
    });

    await relayToMake("wa_offer_followup", {
      phone,
      property: offerProp,
      conversation_id: conversationId,
      agent_id: agentId,
      delivered: sent.ok,
      wa_message_id: msgId,
      error: sent.ok ? null : String(sent.error),
      message: text,
    });

    await notifyAgentOffer(supabase, {
      conversation_id: conversationId,
      phone,
      step: "offer_followup",
      property_name: offerProp.name,
      property_url: offerProp.url,
      price: offerProp.price,
      message: text,
      delivered: sent.ok,
      error: sent.ok ? null : String(sent.error),
    });

    if (sent.ok) {
      await notifyClientOfferEmail(supabase, {
        phone,
        conversation_id: conversationId,
        property: offerProp,
        step: "offer_followup",
      });
    }

    return { ok: sent.ok, wa_message_id: msgId };
  };


  // ---------------------------------------------------------- listing_opened
  // Admin / site: clientul a deschis anunțul ales (pentru dashboardul de tranzacții).
  if (action === "listing_opened") {
    const phone = normalizeRoMobile(body.phone || "") || (body.phone || "").trim();
    const propertyId = (body.property_id || "").trim();
    if (!propertyId) return json({ error: "property_id_required" }, 400);
    const { data: prop } = await supabase
      .from("properties")
      .select("id, name, slug")
      .eq("id", propertyId)
      .maybeSingle();
    // Agentul alocat discuției, ca raportul pe agent din dashboard să fie corect.
    let openedAgentId: string | null = null;
    if (body.conversation_id || phone) {
      const q = supabase.from("wa_conversations").select("assigned_agent_id").limit(1);
      const { data: convRow } = body.conversation_id
        ? await q.eq("id", body.conversation_id).maybeSingle()
        : await q.eq("phone_normalized", phone).order("updated_at", { ascending: false }).maybeSingle();
      openedAgentId = (convRow?.assigned_agent_id as string) ?? null;
    }
    await supabase.from("wa_transaction_events").insert({
      conversation_id: body.conversation_id ?? null,
      agent_id: openedAgentId,
      phone_normalized: phone,
      property_id: propertyId,
      property_name: (prop?.name as string) ?? null,
      property_slug: (prop?.slug as string) ?? null,
      property_url: prop?.slug ? `https://realtrust.ro/proprietate/${prop.slug}` : null,
      event: "listing_opened",
      status: "opened",
      source: fromMake ? "make" : "admin",
    });
    await relayToMake("wa_listing_opened", { phone, property_id: propertyId });
    return json({ ok: true });
  }

  // ------------------- offer_intro / offer_confirm / offer_meeting / offer_direct_chat
  // `offer_intro`      → mesaj înainte de ofertă: clientul află că ofertele vin
  //                      direct pe WhatsApp, nu doar în discuția din Admin.
  // `offer_confirm`    → mesaj după ofertă: confirmă livrarea și cheamă la
  //                      vizionare și negociere, ca discuția să nu se oprească.
  // `offer_meeting`    → propune un punct de întâlnire concret pentru vizionare
  //                      și negociere, după ofertă.
  // `offer_direct_chat`→ îi spune clientului că poate scrie oricând direct pe
  //                      WhatsApp și îi dă linkul chatului.
  // `meeting_confirmed`→ agentul a confirmat vizionarea: clientul primește data,
  //                      ora, locul (la apartament) și linkul chatului direct.
  const OFFER_STEP_ACTIONS = ["offer_intro", "offer_confirm", "offer_meeting", "offer_direct_chat", "meeting_confirmed"];
  if (OFFER_STEP_ACTIONS.includes(action)) {

    const requestedPhone = normalizeRoMobile(body.phone || "");
    if (!requestedPhone) return json({ error: "phone_invalid" }, 400);

    const { data: conv } = await (body.conversation_id
      ? supabase.from("wa_conversations")
          .select("id, assigned_agent_id, phone_normalized").eq("id", body.conversation_id).maybeSingle()
      : supabase.from("wa_conversations")
          .select("id, assigned_agent_id, phone_normalized").in("phone_normalized", phoneVariants(requestedPhone))
          .order("updated_at", { ascending: false }).limit(1).maybeSingle());
    if (!conv?.id) return json({ error: "conversation_not_found" }, 404);
    const phone = conversationOfferRecipient(conv.phone_normalized, requestedPhone);
    if (!phone) return json({ error: "conversation_recipient_mismatch" }, 403);
    // Anti-spam: refuz/DNC/retras + max 1 mesaj automat / 24h.
    const stepGuard = await checkAutoSend(supabase, { phone, conversationId: conv.id as string, kind: action });
    if (!stepGuard.allowed) return json({ ok: false, skipped: true, error: "auto_send_blocked", reason: stepGuard.reason }, 409);
    const stepAgentId = (conv.assigned_agent_id as string) ?? null;

    // Apartamentul din discuție (dacă a fost deja ales) — pentru context în mesaj.
    let stepProp: { id: string; name: string; slug: string | null; url: string | null; price: number | null } | null = null;
    const stepPropertyId = (body.property_id || "").trim() ||
      (await lastConversationPropertyId(supabase, conv.id as string)) || "";
    if (stepPropertyId) {
      const { data: prop } = await supabase
        .from("properties")
        .select("id, name, slug, size, capital_necesar, price_per_sqm")
        .eq("id", stepPropertyId)
        .maybeSingle();
      if (prop) {
        const price = Number(prop.capital_necesar) ||
          (prop.price_per_sqm && prop.size
            ? Math.round(Number(prop.price_per_sqm) * Number(prop.size))
            : 0);
        stepProp = {
          id: prop.id as string,
          name: prop.name as string,
          slug: (prop.slug as string) ?? null,
          url: prop.slug ? `https://realtrust.ro/proprietate/${prop.slug}` : null,
          price: price || null,
        };
      }
    }

    const WA_CHAT_LINK = "https://wa.me/40733783540";

    const meetingWhen = String(body.meeting_at ?? body.when ?? "").trim();

    const autoStepText = action === "meeting_confirmed"
      ? [
        `Vizionare confirmată${stepProp ? ` pentru ${stepProp.name}` : ""}.`,
        meetingWhen ? `Data și ora: ${meetingWhen}.` : "Vă confirmăm ziua și ora imediat ce le stabilim.",
        `Locul: direct la apartament${stepProp?.name ? ` (${stepProp.name})` : ""}.`,
        "Vă rugăm să confirmați cu DA ca să blocăm intervalul.",
        `Dacă vreți să mutați ora, scrieți-mi aici: ${WA_CHAT_LINK}`,
        stepProp?.url ? `Anunțul complet: ${stepProp.url}` : "",
      ].filter(Boolean).join("\n")
      : action === "offer_intro"
      ? [
        `Pregătim oferta${stepProp ? ` pentru ${stepProp.name}` : ""} și o primiți direct aici, pe WhatsApp.`,
        "Veți primi prețul final, Property Management-ul și costurile de achiziție, plus linkul anunțului complet.",
        "Dacă aveți o preferință de buget sau de dată pentru vizionare, scrieți-mi acum și o includem în ofertă.",
      ].join("\n")
      : action === "offer_meeting"
      ? [
        `Pentru vizionare și negociere${stepProp ? ` la ${stepProp.name}` : ""} vă propun o întâlnire.`,
        `Ne întâlnim direct la apartament${stepProp?.name ? ` (${stepProp.name})` : ""}, ca să vedeți totul la fața locului.`,
        "Program de vizionări: 09:00–20:00, luni–sâmbătă.",
        "Spuneți-mi ziua și intervalul care vă convin (astăzi sau mâine) și confirm întâlnirea.",
        stepProp?.url ? `Anunțul complet: ${stepProp.url}` : "",
      ].filter(Boolean).join("\n")
      : action === "offer_direct_chat"
      ? [
        "Îmi puteți scrie oricând direct pe WhatsApp — răspundem în programul 09:00–20:00, luni–sâmbătă.",
        `Chat direct: ${WA_CHAT_LINK}`,
        "Ofertele, prețurile și pozele apartamentelor vin direct aici, în această discuție.",
        stepProp?.url ? `Anunțul discutat: ${stepProp.url}` : "",
      ].filter(Boolean).join("\n")
      : [
        `Oferta${stepProp ? ` pentru ${stepProp.name}` : ""} a fost livrată aici, în discuție.`,
        stepProp?.price
          ? `Preț de pornire: ${stepProp.price.toLocaleString("ro-RO")} €.`
          : "",
        "Următorii pași: stabilim vizionarea (astăzi sau mâine) și transmitem oferta dvs. proprietarului.",
        "Spuneți-mi ziua potrivită pentru vizionare și suma cu care intrăm în negociere.",
        stepProp?.url ? `Anunțul complet: ${stepProp.url}` : "",
      ].filter(Boolean).join("\n");


    const stepText = (body.message || "").trim() || autoStepText;
    const sentStep = await sendToMeta({
      messaging_product: "whatsapp",
      to: phone.replace(/^\+/, ""),
      type: "text",
      text: { preview_url: false, body: stepText },
    });
    const stepMsgId = sentStep.body?.messages?.[0]?.id ?? null;

    await supabase.from("wa_messages").insert({
      conversation_id: conv.id,
      wa_message_id: stepMsgId,
      direction: "outbound",
      role: "assistant",
      content: stepText,
      tool_call: { auto_reply: action },
      error: sentStep.ok ? null : String(sentStep.error).slice(0, 500),
    });

    await supabase.from("wa_transaction_events").insert({
      conversation_id: conv.id,
      agent_id: stepAgentId,
      phone_normalized: phone,
      property_id: stepProp?.id ?? null,
      property_name: stepProp?.name ?? null,
      property_slug: stepProp?.slug ?? null,
      property_url: stepProp?.url ?? null,
      price: stepProp?.price ?? null,
      event: action,
      status: sentStep.ok ? "sent" : "failed",
      wa_message_id: stepMsgId,
      error: sentStep.ok ? null : String(sentStep.error).slice(0, 500),
      source: fromMake ? "make" : "admin",
      payload: { step: action },
    });

    await relayToMake(`wa_${action}`, {

      phone,
      conversation_id: conv.id,
      agent_id: stepAgentId,
      property: stepProp,
      message: stepText,
      delivered: sentStep.ok,
      wa_message_id: stepMsgId,
      error: sentStep.ok ? null : String(sentStep.error),
    });

    await notifyAgentOffer(supabase, {
      conversation_id: conv.id as string,
      phone,
      step: action,
      property_name: stepProp?.name ?? null,
      property_url: stepProp?.url ?? null,
      price: stepProp?.price ?? null,
      message: stepText,
      delivered: sentStep.ok,
      error: sentStep.ok ? null : String(sentStep.error),
    });

    // „Ofertă livrată” → clientul primește și pe e-mail oferta cu prețul real
    // din anunț și linkul chatului, ca să nu mai întrebe unde ne găsește.
    if (sentStep.ok && stepProp && action === "offer_confirm") {
      await notifyClientOfferEmail(supabase, {
        phone,
        conversation_id: conv.id as string,
        property: stepProp,
        step: "offer_confirm",
      });
    }



    return json({
      ok: sentStep.ok,
      delivered: sentStep.ok,
      wa_message_id: stepMsgId,
      conversation_id: conv.id,
      error: sentStep.ok ? null : sentStep.error,
    });
  }


  // ------------------------------------------- offer_followup / negotiation
  // Dashboardul de tranzacții: discuția nu se oprește la alegerea apartamentului.
  // `offer_followup` trimite automat mesajul cu oferta și pașii următori,
  // `negotiation` marchează intrarea în negociere (opțional cu mesaj text).
  if (action === "offer_followup" || action === "negotiation") {
    const requestedPhone = normalizeRoMobile(body.phone || "");
    if (!requestedPhone) return json({ error: "phone_invalid" }, 400);

    const { data: conv } = await (body.conversation_id
      ? supabase.from("wa_conversations")
          .select("id, assigned_agent_id, phone_normalized").eq("id", body.conversation_id).maybeSingle()
      : supabase.from("wa_conversations")
          .select("id, assigned_agent_id, phone_normalized").in("phone_normalized", phoneVariants(requestedPhone))
          .order("updated_at", { ascending: false }).limit(1).maybeSingle());
    if (!conv?.id) return json({ error: "conversation_not_found" }, 404);
    const phone = conversationOfferRecipient(conv.phone_normalized, requestedPhone);
    if (!phone) return json({ error: "conversation_recipient_mismatch" }, 403);
    const offerGuard = await checkAutoSend(supabase, { phone, conversationId: conv.id as string, kind: action });
    if (!offerGuard.allowed) return json({ ok: false, skipped: true, error: "auto_send_blocked", reason: offerGuard.reason }, 409);
    const convAgentId = (conv.assigned_agent_id as string) ?? null;

    const propertyId = (body.property_id || "").trim() ||
      (await lastConversationPropertyId(supabase, conv.id as string)) || "";
    if (propertyId) {
      const { data: prop } = await supabase
        .from("properties")
        .select("id, name, slug, rooms, size, location, capital_necesar, price_per_sqm")
        .eq("id", propertyId)
        .maybeSingle();
      if (!prop) return json({ error: "property_not_found" }, 404);
      const price = Number(prop.capital_necesar) ||
        (prop.price_per_sqm && prop.size
          ? Math.round(Number(prop.price_per_sqm) * Number(prop.size))
          : 0);
      offerProp = {
        id: prop.id as string,
        name: prop.name as string,
        slug: (prop.slug as string) ?? null,
        rooms: (prop.rooms as number) ?? null,
        size: (prop.size as number) ?? null,
        location: (prop.location as string) ?? null,
        price: price || null,
        url: `https://realtrust.ro/proprietate/${prop.slug}`,
      };
    }

    if (action === "offer_followup") {
      if (!offerProp) return json({ error: "property_id_required" }, 400);
      const res = await sendOfferFollowup(conv.id as string, phone, convAgentId);
      return json({
        ok: !!res?.ok,
        delivered: !!res?.ok,
        wa_message_id: res?.wa_message_id ?? null,
        conversation_id: conv.id,
      });
    }

    // negotiation: negociere pe runde, cu oferte tot mai jos, până la încheiere.
    // Make poate trimite `round` explicit; altfel îl deducem din pașii deja salvați.
    const { count: negCount } = await supabase
      .from("wa_transaction_events")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conv.id)
      .eq("event", "negotiation");
    const round = Math.max(1, Math.min(4, Number(body.round) || (negCount ?? 0) + 1));
    const basePrice = offerProp?.price ?? null;
    // Runda 1 = prețul cerut, apoi -3%, -5%, iar runda 4 închide tranzacția.
    const stepDiscount = [0, 0.03, 0.05, 0.05][round - 1];
    const offerPrice = basePrice ? Math.round(basePrice * (1 - stepDiscount)) : null;
    const priceTxt = offerPrice ? `${offerPrice.toLocaleString("ro-RO")} EUR` : null;
    const closing = round >= 4;
    const autoText = closing
      ? `Am ajuns la un acord${priceTxt ? ` la ${priceTxt}` : ""}${offerProp ? ` pentru ${offerProp.name}` : ""}. Următorii pași: rezervarea, antecontractul la notar și programarea semnării. Vă trimit lista de documente și două variante de dată.`
      : round === 1
        ? `Am transmis oferta dvs. proprietarului${offerProp ? ` pentru ${offerProp.name}` : ""}. Revenim cu răspunsul și, dacă acceptă, programăm actele.`
        : `Am renegociat${offerProp ? ` pentru ${offerProp.name}` : ""}: proprietarul poate coborî la ${priceTxt ?? "un preț mai bun"}${round >= 3 ? ", cu plata rapidă și mobilierul incluse" : ""}. Confirmați și trecem la rezervare?`;
    const text = (body.message || "").trim() || autoText;
    const sent = await sendToMeta({
      messaging_product: "whatsapp",
      to: phone.replace(/^\+/, ""),
      type: "text",
      text: { preview_url: false, body: text },
    });
    const negMsgId = sent.body?.messages?.[0]?.id ?? null;
    await supabase.from("wa_messages").insert({
      conversation_id: conv.id,
      wa_message_id: negMsgId,
      direction: "outbound",
      role: "assistant",
      content: text,
      tool_call: { auto_reply: "negotiation" },
      error: sent.ok ? null : String(sent.error).slice(0, 500),
    });
    await supabase.from("wa_transaction_events").insert({
      conversation_id: conv.id,
      agent_id: convAgentId,
      phone_normalized: phone,
      property_id: offerProp?.id ?? null,
      property_name: offerProp?.name ?? null,
      property_slug: offerProp?.slug ?? null,
      property_url: offerProp?.url ?? null,
      price: offerPrice ?? offerProp?.price ?? null,
      event: "negotiation",
      status: sent.ok ? "sent" : "failed",
      wa_message_id: negMsgId,
      error: sent.ok ? null : String(sent.error).slice(0, 500),
      source: fromMake ? "make" : "admin",
      payload: {
        step: closing ? "incheiere" : "negociere",
        round,
        offer_price: offerPrice,
        list_price: basePrice,
        closing,
      },
    });
    await relayToMake("wa_negotiation", {
      phone,
      conversation_id: conv.id,
      agent_id: convAgentId,
      property: offerProp,
      message: text,
      round,
      offer_price: offerPrice,
      list_price: basePrice,
      closing,
      next_round: closing ? null : round + 1,
      delivered: sent.ok,
      wa_message_id: negMsgId,
      error: sent.ok ? null : String(sent.error),
    });
    await notifyAgentOffer(supabase, {
      conversation_id: conv.id as string,
      phone,
      step: "negotiation",
      property_name: offerProp?.name ?? null,
      property_url: offerProp?.url ?? null,
      price: offerProp?.price ?? null,
      message: text,
      delivered: sent.ok,
      error: sent.ok ? null : String(sent.error),
    });
    return json({
      ok: sent.ok,
      delivered: sent.ok,
      wa_message_id: negMsgId,
      conversation_id: conv.id,
      round,
      offer_price: offerPrice,
      closing,
      next_round: closing ? null : round + 1,
      error: sent.ok ? null : sent.error,
    });
  }


  // ---------------------------------------------------------------- agent_reply
  if (action === "agent_reply") {
    const phone = normalizeRoMobile(body.phone || "");
    const text = (body.message || "").trim().slice(0, 4000);
    if (!phone) return json({ error: "phone_invalid" }, 400);
    if (!text) return json({ error: "message_required" }, 400);

    // Destinatar bounded: nu trimitem niciodată către numere interne
    // RealTrust sau către numere din lista de excludere (DNC/refuzuri).
    if (isInternalWaNumber(phone)) {
      return json({ error: "recipient_blocked", detail: "număr intern RealTrust" }, 403);
    }
    const { data: dncHit } = await supabase
      .from("wa_dnc_list")
      .select("label")
      .in("phone_normalized", phoneVariants(phone))
      .limit(1)
      .maybeSingle();
    if (dncHit) {
      return json({ error: "recipient_blocked", detail: `număr în lista de excludere (${dncHit.label})` }, 403);
    }

    // Conversația existentă sau una nouă, ca să rămână un thread complet.
    const { data: conv } = await supabase
      .from("wa_conversations")
      .select("id, window_expires_at, prospect_id, assigned_agent_id")
      .eq("phone_normalized", phone)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let conversationId = conv?.id as string | undefined;
    if (!conversationId) {
      // Destinatar legat de date existente: fără conversație, numărul trebuie
      // să aparțină prospectului indicat — nu trimitem către numere arbitrare.
      const prospectId = (body.prospect_listing_id || "").trim();
      if (!prospectId) {
        return json({ error: "recipient_unknown", detail: "număr fără conversație sau prospect asociat" }, 403);
      }
      const { data: pr } = await supabase
        .from("prospect_listings")
        .select("phone_normalized, contact_phone")
        .eq("id", prospectId)
        .maybeSingle();
      const allowed = new Set(phoneVariants(phone));
      const prPhones = [pr?.phone_normalized, pr?.contact_phone]
        .map((x) => normalizeRoMobile(String(x || "")))
        .filter(Boolean) as string[];
      if (!prPhones.some((x) => phoneVariants(x).some((v) => allowed.has(v)))) {
        return json({ error: "recipient_unknown", detail: "numărul nu corespunde prospectului" }, 403);
      }
      const { data: created, error: convErr } = await supabase
        .from("wa_conversations")
        .insert({
          phone_normalized: phone,
          status: "active",
          assigned_channel: "make_agent",
          prospect_id: body.prospect_listing_id ?? null,
        })
        .select("id")
        .single();
      if (convErr) return json({ error: "conversation_create_failed", details: convErr.message }, 500);
      conversationId = created.id;
    }

    // Poarta comună înainte de orice ieșire: DNC, refuz, conversație
    // retrasă, garda doi pași și ritmul 1/24h — nu doar DNC, ca înainte.
    // `property_offer` ajunge aici transformat în `agent_reply`, cu
    // eticheta lui, ca raportul să arate ruta reală.
    const replyGuard = await checkAutoSend(supabase, {
      phone,
      conversationId,
      kind: offerProp ? "property_offer" : "agent_reply",
      text,
    });
    if (!replyGuard.allowed) {
      return json({
        ok: false, skipped: true, delivered: false,
        error: "auto_send_blocked", reason: replyGuard.reason,
        conversation_id: conversationId,
      }, 409);
    }

    const windowOpen = !!conv?.window_expires_at &&
      new Date(conv.window_expires_at).getTime() > Date.now();

    // Fereastra de 24h închisă → NU înlocuim răspunsul agentului cu un șablon
    // generic (clientul ar primi alt mesaj, iar în Admin ar apărea ca livrat).
    // Marcăm explicit mesajul ca nelivrat, ca să se vadă în Conversații live.
    if (!windowOpen && body.allow_template) {
      // Cerere explicită din Make: trimitem șablonul aprobat, marcat clar ca
      // șablon (nu pretindem că textul agentului a ajuns la client).
      const tplName = body.template_name || await preferredIntroTemplate();
      const tplLang = body.template_language || "ro";
      const tplParams = tplName === "prospect_intro_premium_v6"
        ? [{ type: "text", text: String(body.zone || "Timișoara").trim() || "Timișoara" }]
        : [];
      // Șablonul arbitrar cerut de Make trece prin aceeași poartă, cu
      // numele lui real (intro deja trimis, garda doi pași, DNC).
      const tplGuard = await checkAutoSend(supabase, {
        phone, conversationId, kind: "agent_reply_template", template: tplName,
      });
      if (!tplGuard.allowed) {
        return json({
          ok: false, skipped: true, delivered: false, template_sent: false,
          error: "auto_send_blocked", reason: tplGuard.reason,
          conversation_id: conversationId,
        }, 409);
      }
      const sentTpl = await sendToMeta({
        messaging_product: "whatsapp",
        to: phone.replace(/^\+/, ""),
        type: "template",
        template: {
          name: tplName,
          language: { code: tplLang },
          ...(tplParams.length > 0
            ? { components: [{ type: "body", parameters: tplParams }] }
            : {}),
        },
      });
      const tplMsgId = sentTpl.body?.messages?.[0]?.id ?? null;

      await supabase.from("wa_messages").insert({
        conversation_id: conversationId,
        wa_message_id: tplMsgId,
        direction: "outbound",
        role: "assistant",
        content: `[șablon ${tplName}] (textul agentului nu poate fi livrat în afara ferestrei de 24h: ${text})`,
        template_name: tplName,
        error: sentTpl.ok ? null : String(sentTpl.error).slice(0, 500),
      });

      await supabase.from("make_lead_events").insert({
        direction: "inbound",
        event: "agent_reply",
        lead_id: body.lead_id ?? null,
        prospect_listing_id: body.prospect_listing_id ?? null,
        conversation_id: conversationId,
        phone_normalized: phone,
        message: text,
        status: sentTpl.ok ? "sent_template" : "failed",
        wa_message_id: tplMsgId,
        error: sentTpl.ok ? null : String(sentTpl.error).slice(0, 500),
        payload: {
          source: fromMake ? "make" : "internal",
          window_open: false,
          template_name: tplName,
          agent_text_delivered: false,
        },
      });

      await logOffer({
        conversationId,
        waMsgId: tplMsgId,
        ok: sentTpl.ok,
        status: sentTpl.ok ? "sent_template" : "failed",
        error: sentTpl.ok ? null : String(sentTpl.error),
      });

      return json(
        {
          ok: sentTpl.ok,
          delivered: false,
          template_sent: sentTpl.ok,
          template_name: tplName,
          conversation_id: conversationId,
          wa_message_id: tplMsgId,
          note: "agent_text_not_delivered_outside_24h_window",
          meta_error: sentTpl.ok ? undefined : sentTpl.error,
        },
        sentTpl.ok ? 200 : 502,
      );
    }

    if (!windowOpen) {
      await supabase.from("wa_messages").insert({
        conversation_id: conversationId,
        direction: "outbound",
        role: "assistant",
        content: text,
        error: "outside_24h_window_not_delivered",
      });
      await supabase.from("make_lead_events").insert({
        direction: "inbound",
        event: "agent_reply",
        lead_id: body.lead_id ?? null,
        prospect_listing_id: body.prospect_listing_id ?? null,
        conversation_id: conversationId,
        phone_normalized: phone,
        message: text,
        status: "failed",
        error: "outside_24h_window_not_delivered",
        payload: { source: fromMake ? "make" : "internal", window_open: false },
      });
      await logOffer({
        conversationId,
        ok: false,
        status: "failed",
        error: "outside_24h_window_not_delivered",
      });
      return json(
        {
          ok: false,
          delivered: false,
          conversation_id: conversationId,
          error: "outside_24h_window_not_delivered",
        },
        409,
      );
    }

    const sent = await sendToMeta({
      messaging_product: "whatsapp",
      to: phone.replace(/^\+/, ""),
      type: "text",
      text: { preview_url: false, body: text },
    });

    const waMsgId = sent.body?.messages?.[0]?.id ?? null;

    await supabase.from("wa_messages").insert({
      conversation_id: conversationId,
      wa_message_id: waMsgId,
      direction: "outbound",
      role: "assistant",
      content: text,
      error: sent.ok ? null : String(sent.error).slice(0, 500),
    });

    if (sent.ok) {
      await supabase.from("wa_conversations")
        .update({ last_outbound_at: new Date().toISOString() })
        .eq("id", conversationId);
    }

    await supabase.from("make_lead_events").insert({
      direction: "inbound",
      event: "agent_reply",
      lead_id: body.lead_id ?? null,
      prospect_listing_id: body.prospect_listing_id ?? null,
      conversation_id: conversationId,
      phone_normalized: phone,
      message: text,
      status: sent.ok ? "sent" : "failed",
      wa_message_id: waMsgId,
      error: sent.ok ? null : String(sent.error).slice(0, 500),
      payload: { source: fromMake ? "make" : "internal", window_open: windowOpen },
    });

    const convAgentId = (conv?.assigned_agent_id as string) ?? null;

    await logOffer({
      conversationId,
      waMsgId,
      ok: sent.ok,
      status: sent.ok ? "sent" : "failed",
      error: sent.ok ? null : String(sent.error),
      agentId: convAgentId,
    });

    // Mesajul agentului merge și în Make, ca să apară în discuția live acolo.
    if (!fromMake) {
      await relayToMake("wa_agent_reply", {
        phone,
        conversation_id: conversationId,
        agent_id: convAgentId,
        message: text,
        status: sent.ok ? "sent" : "failed",
        wa_message_id: waMsgId,
        window_open: windowOpen,
        property: offerProp,
      });
    }


    // Apartamentul ales → discuția continuă singură cu pașii următori.
    let followup: { ok: boolean; wa_message_id: string | null } | null = null;
    if (offerProp && sent.ok && body.skip_followup !== true) {
      followup = await sendOfferFollowup(conversationId, phone, convAgentId);
    }

    return json(
      {
        ok: sent.ok,
        conversation_id: conversationId,
        wa_message_id: waMsgId,
        delivered: sent.ok,
        followup_sent: followup?.ok ?? false,
        meta_error: sent.ok ? undefined : sent.error,
      },
      sent.ok ? 200 : 502,
    );
  }

  // ---------------------------------------------------------------- relay_lead
  if (action === "relay_lead") {
    const leadId = (body.lead_id || "").trim();
    if (!leadId) return json({ error: "lead_id_required" }, 400);

    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("id, name, whatsapp_number, message, source, created_at, property_type, property_area")
      .eq("id", leadId)
      .maybeSingle();
    if (leadErr || !lead) return json({ error: "lead_not_found" }, 404);

    const phone = normalizeRoMobile(lead.whatsapp_number || "");

    // Poarta comună înainte de relay și de șablonul intro direct: Make nu
    // mai primește lead-ul spre contactare, iar backup-ul WhatsApp nu mai
    // pleacă, dacă numărul e DNC/refuzat/în fluxul doi pași/intro deja trimis.
    const introTemplate = phone ? await preferredIntroTemplate() : null;
    if (phone) {
      const relayGuard = await checkAutoSend(supabase, {
        phone, kind: "relay_lead", template: introTemplate,
      });
      if (!relayGuard.allowed) {
        await supabase.from("make_lead_events").insert({
          direction: "outbound",
          event: "relay_lead",
          lead_id: lead.id,
          phone_normalized: phone,
          message: lead.message,
          status: "blocked",
          error: relayGuard.reason,
          payload: { guard: relayGuard.reason, template_name: introTemplate },
        });
        return json({
          ok: false, skipped: true,
          error: "auto_send_blocked", reason: relayGuard.reason,
          relay: null, whatsapp: null,
        }, 409);
      }
    }

    const relay = await relayToMake("agent_lead_manual", {
      lead_id: lead.id,
      name: lead.name,
      phone,
      message: lead.message,
      lead_source: lead.source,
      property_type: lead.property_type,
      property_area: lead.property_area,
      created_at: lead.created_at,
    });

    // Backup: dacă Make nu e disponibil (sau se cere explicit), trimitem mesajul
    // pe WhatsApp direct din sistem, ca prospectul să nu rămână fără răspuns.
    let waResult: Record<string, unknown> | null = null;
    if (phone && introTemplate && (body.also_whatsapp || !relay.ok)) {
      const sent = await sendToMeta({
        messaging_product: "whatsapp",
        to: phone.replace(/^\+/, ""),
        type: "template",
        template: {
          name: introTemplate,
          language: { code: "ro" },
          ...(introTemplate === "prospect_intro_premium_v6"
            ? {
                components: [{
                  type: "body",
                  parameters: [{
                    type: "text",
                    text: "Timișoara",
                  }],
                }],
              }
            : {}),
        },
      });
      waResult = {
        ok: sent.ok,
        wa_message_id: sent.body?.messages?.[0]?.id ?? null,
        error: sent.ok ? null : String(sent.error).slice(0, 300),
      };
    }

    await supabase.from("make_lead_events").insert({
      direction: "outbound",
      event: "relay_lead",
      lead_id: lead.id,
      phone_normalized: phone,
      message: lead.message,
      status: relay.ok ? "sent" : (waResult?.ok ? "sent_whatsapp_backup" : "failed"),
      wa_message_id: (waResult?.wa_message_id as string) ?? null,
      error: relay.ok ? null : (relay.error || relay.skipped || "make_failed"),
      payload: { relay, wa: waResult },
    });

    return json({ ok: relay.ok || !!waResult?.ok, relay, whatsapp: waResult });
  }

  return json({ error: "unknown_action", action }, 400);
});
