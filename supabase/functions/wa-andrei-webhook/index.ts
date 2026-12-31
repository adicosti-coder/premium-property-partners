// wa-andrei-webhook — Meta WhatsApp Cloud API webhook (verify + inbound).
// Public endpoint (verify_jwt = false). Validates signature via WHATSAPP_APP_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2";
import { relayToMake } from "../_shared/makeRelay.ts";
import { verifyWhatsAppSubscription } from "../_shared/waWebhookVerification.ts";
import { extractWaLeadDetails, waEngagementBonus, gradeForScore, waSimulationFields } from "../_shared/waLeadExtract.ts";
import { leadNotificationState, ownerTwoStepLeadState } from "../_shared/leadNotificationPolicy.ts";
import { canonicalWaPhone, phoneVariants, reservePhoneSend, markPhoneSent } from "../_shared/waPhone.ts";
import {
  isHotelCalcRequest, looksLikeOwnerQuestion, ownerOutreachConsentCheck, OWNER_CONSENT_UNVERIFIED_ACK, isOwnerOutreachTemplate,
  ownerOutreachReplySignals, ownerOutreachObjectionReply, OWNER_CUSTOM_NOTES_ACK, OWNER_LISTING_CLOSED_ACK,
  WA_OWNER_TWO_STEP_TEMPLATE, TWO_STEP_BUTTONS, TWO_STEP_OPT_OUT_CLOSING,
  classifyTwoStepFirstReply, classifyTwoStepSecondReply, ownerOutreachPreviewUrl, twoStepSecondMessage, waButtonPress,
} from "../_shared/waOwnerOutreachTemplate.ts";
import { recordOwnerConsent } from "../_shared/ownerConsentApproval.ts";
import {
  ACK_MESSAGE,
  buildIntakeMessage,
  clientPreparedReply,
  clientCallSummary,
  loadProspectContext,
  autoReplyText,
  OWNER_HANDOVER_KINDS,
  OWNER_HOTEL_CALC_ACK,
  detectPublishIntent,
  PUBLISH_CONSENT_ACK,
  PUBLISH_REVOKE_ACK,
  publishConsentRequestText,
  isConditionalConsent,
  isClearRefusal,
  PUBLISH_CONSENT_RECONFIRM_TEXT,
  isSimpleGreeting,
  ownerGreetingReply,
} from "../_shared/waAutoReply.ts";
import { isAgencyProspect } from "../_shared/ownerOutreachEligibility.ts";
import { loadTwoStepFlowState } from "../_shared/waAutoSendGuard.ts";
import { PUBLISH_REVOKE_NOT_PUBLISHED_ACK } from "../_shared/waExitGuard.ts";
import {
  extractOwnerZoneCorrection, resolveOwnerZone,
} from "../_shared/ownerStateMachine.ts";
import {
  isFirstContactSource,
  shouldReleaseFirstContactClaimOnDeliveryStatus,
} from "../_shared/ownerOutreachAutomation.ts";
import { notifyClientChatLink } from "../_shared/waClientEmail.ts";
import { notifyAgentInbound, notifyOwnerHandover, notifyClientCallRequest, ADMIN_WA_ALERT_NUMBERS, type OwnerHandoverResult } from "../_shared/waAgentNotify.ts";
import { notifyConsentReply } from "../_shared/waPublishConsentNotify.ts";
import {
  autoAckBlockedWithoutStep2OnRefusalDelivery, logWaDecision,
} from "../_shared/waDecisionLog.ts";
import {
  TAKEOVER_TEST_STEP2_BUTTONS, isTakeoverTestTemplate, takeoverTestCohort,
  takeoverTestStep2Message, warmReplyAlertText,
} from "../_shared/ownerTakeoverTestPolicy.ts";
import { ADMIN_INSPECTION_PHONE, OWNER_WAITING_ADMIN_TEXT, parseInspectionReply, handleInspectionDecision } from "../_shared/listingInspection.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-hub-signature-256",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function normalizeRoPhone(raw: string): string {
  // Numerele românești → +40XXXXXXXXX (curăță 0040 / 40 / 07…); restul rămân +cifre.
  const ro = canonicalWaPhone(raw);
  if (ro) return ro;
  const c = (raw || "").replace(/[^\d]/g, "");
  return c ? `+${c}` : "";
}

/**
 * Acordul proprietarului pe WhatsApp pentru preluarea anunțului pe realtrust.ro.
 * „CONFIRM” → salvăm dovada acordului și pornim publicarea prin fluxul existent.
 * „RETRAG” → marcăm retragerea și scoatem imediat anunțul de pe site.
 */
async function handlePublishIntent(
  supabase: any,
  args: {
    phone: string;
    intent: "consent" | "revoke";
    message: string;
    supabaseUrl: string;
    serviceKey: string;
    /** Cererea de acord validată (ex. mesajul cu butoane confirmat de Make). */
    consentId?: string | null;
    trigger?: string;
    requestTemplate?: string | null;
  },
): Promise<{ waitingAdmin: boolean; removedListing?: boolean }> {
  const { phone, intent, message, supabaseUrl, serviceKey } = args;
  const nowIso = new Date().toISOString();

  // Potrivim numărul în toate formele salvate (+407…, 407…, 07…).
  const variants = phoneVariants(phone);
  // 1) Anunțul pentru care s-a cerut acordul (cea mai recentă cerere deschisă).
  let pendingQuery = supabase
    .from("wa_publish_consents")
    .select("id, prospect_listing_id")
    .in("phone_normalized", variants)
    .not("prospect_listing_id", "is", null)
    .is("revoked_at", null)
    .in("status", ["requested", "pending_approval", "granted"]);
  if (args.consentId) pendingQuery = pendingQuery.eq("id", args.consentId);
  const { data: pendingConsent } = await pendingQuery
    .order("requested_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  let prospect: { id: string; title?: string; zone?: string } | null = null;
  if (pendingConsent?.prospect_listing_id) {
    const { data } = await supabase.from("prospect_listings")
      .select("id, title, zone").eq("id", pendingConsent.prospect_listing_id).maybeSingle();
    prospect = data;
  }
  // 2) Altfel, cel mai recent anunț al acestui număr (oricare format).
  if (!prospect) {
    const { data } = await supabase
      .from("prospect_listings")
      .select("id, title, zone")
      .or(variants.flatMap((v) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(","))
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    prospect = data;
  }

  if (intent === "revoke") {
    const { data: consents } = await supabase
      .from("wa_publish_consents")
      .select("id, property_id, prospect_listing_id")
      .in("phone_normalized", variants)
      .neq("status", "revoked");

    let removedListing = false;
    for (const c of consents ?? []) {
      if (c.property_id) removedListing = true;
      await supabase
        .from("wa_publish_consents")
        .update({ status: "revoked", revoked_at: nowIso, notes: message.slice(0, 500) })
        .eq("id", c.id);
      if (c.property_id) {
        await supabase.from("properties").update({ is_active: false }).eq("id", c.property_id);
      }
      // Retragerea acordului scoate imediat și anunțul public al proprietarului.
      const { data: unpub } = await supabase
        .from("owner_public_listings")
        .update({ is_published: false, unpublished_at: nowIso })
        .or(`consent_id.eq.${c.id}${c.prospect_listing_id ? `,prospect_listing_id.eq.${c.prospect_listing_id}` : ""}`)
        .eq("is_published", true)
        .select("id");
      if (unpub?.length) removedListing = true;
    }
    return { waitingAdmin: false, removedListing };
  }

  // Acord: salvăm dovada. Anunțul rămâne `pending_approval` până la răspunsul
  // adminului 1/2; publicarea pornește direct doar dacă adminul aprobase deja.
  const res = await recordOwnerConsent(supabase, {
    phone,
    prospectId: prospect?.id ?? null,
    consentId: pendingConsent?.prospect_listing_id === prospect?.id ? pendingConsent?.id ?? null : null,
    message,
    trigger: args.trigger ?? "text",
    requestTemplate: args.requestTemplate ?? null,
    supabaseUrl,
    serviceKey,
  });
  return { waitingAdmin: res.waitingAdmin };
}

/**
 * Hand-off către om: cererea de analiză de venit (butonul „Calcul Regim Hotelier”)
 * sau o întrebare scrisă. Rămâne în jurnalul Admin și pe conversație, fără a opri Andrei.
 */
async function recordOwnerHandoff(
  supabase: any,
  args: {
    kind: string;
    phone: string;
    conversationId: string;
    waMessageId: string;
    message: string;
    alert: OwnerHandoverResult | null;
    alertSkipped?: string;
  },
) {
  const event = args.kind === "owner_hotel_calc"
    ? "owner_income_analysis_request"
    : args.kind === "owner_consent_unverified" ? "owner_consent_unverified"
    : args.kind === "owner_custom_notes" ? "owner_custom_notes_handoff" : "owner_question_handoff";
  let prospectId: string | null = null;
  try {
    const variants = phoneVariants(args.phone);
    const { data } = await supabase.from("prospect_listings").select("id")
      .or(variants.flatMap((v) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(","))
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    prospectId = data?.id ?? null;
  } catch { /* best-effort */ }
  const alertOk = !!args.alert && (args.alert.email_sent || args.alert.wa_sent.length > 0);
  const { error } = await supabase.from("make_lead_events").insert({
    direction: "inbound",
    event,
    conversation_id: args.conversationId,
    prospect_listing_id: prospectId,
    phone_normalized: args.phone,
    message: args.message.slice(0, 1000),
    wa_message_id: args.waMessageId,
    status: args.alert ? (alertOk ? "alert_sent" : "alert_failed") : (args.alertSkipped ?? "alert_skipped"),
    error: args.alert && !alertOk ? "email și WhatsApp admin nelivrate" : null,
    payload: {
      kind: args.kind,
      admin_numbers: ADMIN_WA_ALERT_NUMBERS,
      email_sent: args.alert?.email_sent ?? false,
      wa_sent: args.alert?.wa_sent ?? [],
      wa_failed: args.alert?.wa_failed ?? [],
    },
  });
  if (error) console.error("[wa-webhook] handoff event insert failed:", error);
  // Marcăm conversația pentru intervenția umană; starea rămâne, ca Andrei să răspundă în continuare.
  await supabase.from("wa_conversations")
    .update({ handoff_reason: `${event}: ${args.message}`.slice(0, 300) })
    .eq("id", args.conversationId);
}

async function verifySignature(rawBody: string, sigHeader: string, appSecret: string): Promise<boolean> {
  if (!sigHeader || !sigHeader.startsWith("sha256=")) return false;
  const expected = sigHeader.slice("sha256=".length);
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const hex = Array.from(new Uint8Array(sigBuf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== expected.length) return false;
  let r = 0;
  for (let i = 0; i < hex.length; i++) r |= hex.charCodeAt(i) ^ expected.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // ── GET: Meta subscription challenge ─────────────
  if (req.method === "GET") {
    return verifyWhatsAppSubscription(new URL(req.url), Deno.env.get("WHATSAPP_VERIFY_TOKEN"));
  }

  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // ── POST: signature check ─────────────
  const rawBody = await req.text();
  const appSecret = Deno.env.get("WHATSAPP_APP_SECRET") || "";
  const sigHeader = req.headers.get("x-hub-signature-256") || "";

  // Fail closed: without the signing secret we cannot prove the payload came
  // from Meta, so we reject instead of processing forged messages/leads.
  if (!appSecret) {
    console.error("[wa-webhook] WHATSAPP_APP_SECRET missing — rejecting request (fail-closed)");
    return new Response("Webhook not configured", { status: 503 });
  }
  const ok = await verifySignature(rawBody, sigHeader, appSecret);
  if (!ok) {
    console.warn("[wa-webhook] invalid signature");
    return new Response("Forbidden", { status: 403 });
  }

  let payload: any;
  try { payload = JSON.parse(rawBody); } catch { return new Response("Bad JSON", { status: 400 }); }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const internalSecret = Deno.env.get("WA_ANDREI_INTERNAL_SECRET") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const entries = payload?.entry || [];
  const conversationsToReply = new Set<string>();
  // convId → telefon, ca mesajul de calificare să fie personalizat cu datele anunțului.
  const intakeConversations = new Map<string, string>();
  const quickReplyConversations = new Map<string, { phone: string; kind: string; text: string; buttons?: readonly { id: string; title: string }[] }>();

  const { data: agentSettingsEarly } = await supabase
    .from("wa_agent_settings").select("enabled").eq("id", 1).maybeSingle();
  const agentEnabledEarly = !!agentSettingsEarly?.enabled;
  for (const entry of entries) {
    for (const change of entry?.changes || []) {
      const value = change?.value;
      const messages = value?.messages || [];
      const contacts = value?.contacts || [];
      const profileName = contacts?.[0]?.profile?.name || null;

      for (const msg of messages) {
        const waId = msg.id;
        const from = normalizeRoPhone(msg.from);
        const type = msg.type;
        if (!from || !waId) continue;

        // Extract text
        let text = "";
        let mediaUrl: string | null = null;
        if (type === "text") text = msg.text?.body || "";
        else if (type === "button") text = msg.button?.text || "";
        else if (type === "interactive") text = msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || "";
        else if (["image", "audio", "video", "document"].includes(type)) {
          text = `[${type} primit]`;
          mediaUrl = msg[type]?.id ? `wa-media://${msg[type].id}` : null;
        } else {
          text = `[${type}]`;
        }

        // Upsert conversation
        const nowIso = new Date().toISOString();
        const windowExp = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

        const { data: existing } = await supabase.from("wa_conversations")
          .select("id, prospect_id").eq("phone_normalized", from).maybeSingle();

        let convId: string;
        if (existing) {
          convId = existing.id;
          await supabase.from("wa_conversations").update({
            last_inbound_at: nowIso,
            window_expires_at: windowExp,
            wa_profile_name: profileName,
          }).eq("id", convId);
          // Număr existent fără agent → preia Andrei AI.
          await supabase.from("wa_conversations")
            .update({ assigned_agent_id: "a0d7e1a1-0000-4000-8000-00000000a1a1" })
            .eq("id", convId).is("assigned_agent_id", null);
        } else {
          // Try to link a prospect by phone (best-effort)
          let prospectId: string | null = null;
          try {
            const { data: prospect } = await supabase.from("prospect_listings")
              .select("id").eq("phone_normalized", from).limit(1).maybeSingle();
            prospectId = prospect?.id || null;
          } catch {}

          const { data: inserted, error: insErr } = await supabase.from("wa_conversations").insert({
            phone_normalized: from,
            prospect_id: prospectId,
            wa_profile_name: profileName,
            last_inbound_at: nowIso,
            window_expires_at: windowExp,
          }).select("id").single();

          if (insErr || !inserted) {
            console.error("[wa-webhook] conv insert failed:", insErr);
            continue;
          }
          convId = inserted.id;
        }

        // Insert message (idempotent via unique wa_message_id).
        // Apăsarea pe buton se înregistrează ca atare (buton + oră în fir),
        // deosebită de textul liber; comportamentul la acord/întrebare/refuz
        // rămâne cel existent, pe textul butonului.
        const buttonPress = waButtonPress(msg);
        const inboundRow = {
          conversation_id: convId,
          wa_message_id: waId,
          direction: "inbound",
          role: "user",
          content: text,
          media_url: mediaUrl,
        };
        let { error: msgErr } = await supabase.from("wa_messages").insert({
          ...inboundRow,
          message_type: type,
          button_id: buttonPress?.buttonId ?? null,
          button_title: buttonPress?.buttonTitle ?? null,
        });
        // Migrarea coloanelor poate ajunge după deploy-ul funcției: mesajul
        // nu se pierde, se salvează fără marcajul de buton.
        if (msgErr && ["PGRST204", "42703"].includes((msgErr as any).code)) {
          ({ error: msgErr } = await supabase.from("wa_messages").insert(inboundRow));
        }

        if (msgErr) {
          // Duplicate → already processed
          if ((msgErr as any).code === "23505") continue;
          console.error("[wa-webhook] msg insert failed:", msgErr);
          continue;
        }

        // Răspunsul adminului la inspecția unui anunț nou (1/Aprob, 2/Respinge).
        if (from === ADMIN_INSPECTION_PHONE) {
          const decision = parseInspectionReply(msg, text);
          if (decision) {
            try {
              await handleInspectionDecision(supabase, msg, decision, { supabaseUrl, serviceKey });
            } catch (e) {
              console.error("[wa-webhook] inspection decision failed:", e);
            }
            continue;
          }
        }

        // Fiecare mesaj primit (nu doar primul răspuns) merge în Make, ca agentul
        // să vadă conversația completă. Mesajul e deja salvat în Admin (wa_messages).
        const inboundRelay = await relayToMake("wa_inbound_message", {
          conversation_id: convId,
          phone: from,
          profile_name: profileName,
          wa_message_id: waId,
          message_type: type,
          message: text,
          media_url: mediaUrl,
          received_at: new Date().toISOString(),
        });
        try {
          await supabase.from("make_lead_events").insert({
            direction: "inbound",
            event: "wa_inbound_message",
            conversation_id: convId,
            phone_normalized: from,
            message: text,
            wa_message_id: waId,
            status: inboundRelay.ok
              ? "sent"
              : (inboundRelay.skipped ? "make_not_configured" : "failed"),
            error: inboundRelay.ok
              ? null
              : (inboundRelay.error || String(inboundRelay.skipped ?? "make_failed")),
            payload: { profile_name: profileName, message_type: type, relay: inboundRelay },
          });
        } catch (e) {
          console.error("[wa-webhook] make_lead_events insert failed:", e);
        }

        // Backup în timp real pe e-mail, către agentul alocat conversației.
        try {
          const { count: inboundCount } = await supabase
            .from("wa_messages")
            .select("id", { count: "exact", head: true })
            .eq("conversation_id", convId)
            .eq("direction", "inbound");
          const ctxForEmail = await loadProspectContext(supabase, from);
          await notifyAgentInbound(supabase, {
            phone: from,
            profile_name: profileName,
            message: text,
            conversation_id: convId,
            prospect: ctxForEmail,
            first: (inboundCount ?? 1) <= 1,
            meta_response: waId ? `mesaj Meta ${waId}` : null,
          });
        } catch (e) {
          console.error("[wa-webhook] agent email backup failed:", e);
        }

        // Prima interacțiune → mesaj standard de calificare (imobiliare / administrare / rezervare),
        // ca nicio conversație să nu rămână fără răspuns. Apoi preia agentul AI.
        const { count: outboundCount } = await supabase
          .from("wa_messages")
          .select("id", { count: "exact", head: true })
          .eq("conversation_id", convId)
          .eq("direction", "outbound");

        const ownerCtx = outboundCount ? await loadProspectContext(supabase, from) : null;
        // Agențiile nu primesc niciun răspuns automat (doar un om poate răspunde din Admin).
        let agencyContact = false;
        let latestListing: { short_code?: string | null } | null = null;
        try {
          const { data: lp } = await supabase.from("prospect_listings")
            .select("short_code, seller_type, agency_suspicion_score, owner_sentiment, prospect_type, contact_name, title, tags, outreach_status")
            .or(phoneVariants(from).flatMap((v) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(","))
            .order("created_at", { ascending: false }).limit(1).maybeSingle();
          latestListing = lp ?? null;
          agencyContact = !!lp && (isAgencyProspect(lp) || lp.outreach_status === "blocked_agency");
        } catch (e) {
          console.error("[wa-webhook] agency check failed:", e);
        }
        // Pentru clienți, continuăm vizionarea în pași mici folosind mesajele
        // deja salvate: zonă → camere → zi → oră. Proprietarii rămân pe fluxul lor.
        let clientPreparedQuick: { kind: string; text: string } | null = null;
        if (outboundCount && !ownerCtx) {
          const { data: recentMessages } = await supabase
            .from("wa_messages")
            .select("direction, content, tool_call, created_at")
            .eq("conversation_id", convId)
            .order("created_at", { ascending: false })
            .limit(40);
          const chronological = [...(recentMessages ?? [])].reverse() as any[];
          clientPreparedQuick = clientPreparedReply(text, chronological);
          if (clientPreparedQuick?.kind === "client_call_noted") {
            try {
              await notifyClientCallRequest(supabase, {
                phone: from, profile_name: profileName, conversation_id: convId,
                summary: clientCallSummary(chronological, text),
              });
            } catch (e) { console.error("[wa-webhook] client call notify failed:", e); }
          }
        }
        // Răspunsurile pozitive simple („DA”, „De acord”, „ok”, 👍) contează ca
        // acord de publicare doar pentru numerele cărora li s-a cerut acordul
        // (au o linie în wa_publish_consents).
        // Cererea din mesajul cu butoane (Make a confirmat șablonul) contează și
        // când trimiterea Make nu apare în mesajele salvate aici.
        let pendingConsent = false;
        let consentRow: { id: string; status: string; request_template: string | null } | null = null;
        try {
          const { data } = await supabase
            .from("wa_publish_consents")
            .select("id, status, request_template")
            .in("phone_normalized", phoneVariants(from))
            .neq("status", "revoked")
            .order("requested_at", { ascending: false, nullsFirst: false })
            .limit(1)
            .maybeSingle();
          consentRow = data ?? null;
          pendingConsent = !!consentRow && (!!outboundCount || isOwnerOutreachTemplate(consentRow.request_template));
        } catch (e) {
          console.error("[wa-webhook] pending consent check failed:", e);
        }
        // Prima interacțiune → trimitem DIRECT textul fix de calificare (fără AI),
        // ca răspunsul să fie mereu exact cel aprobat.
        const standardQuick = outboundCount ? autoReplyText(text, ownerCtx, { pendingConsent }) : null;
        const isSafetyReply = standardQuick && [
          "quick_no", "quick_stop", "publish_consent", "publish_revoke",
        ].includes(standardQuick.kind);
        const preferClient = clientPreparedQuick && !(clientPreparedQuick.kind === "client_goal_ask" && standardQuick);
        let quick: { kind: string; text: string; buttons?: readonly { id: string; title: string }[] } | null = outboundCount
          ? (isSafetyReply ? standardQuick : (preferClient ? clientPreparedQuick : standardQuick))
          : { kind: "intake", text: buildIntakeMessage() };
        // Butonul „Calcul Regim Hotelier” din primul mesaj (trimis de Make) →
        // predare către om chiar dacă trimiterea Make nu a fost salvată aici.
        if (isHotelCalcRequest(text) && quick?.kind !== "owner_hotel_calc") {
          quick = { kind: "owner_hotel_calc", text: OWNER_HOTEL_CALC_ACK };
        }

        // Predare către om: proprietarul vrea vizionare / colaborare / apel.
        // Alerta se trimite O SINGURĂ DATĂ per conversație (nu la fiecare mesaj repetat).
        if (quick && OWNER_HANDOVER_KINDS.has(quick.kind)) {
          try {
            const { count: alreadyNotified } = await supabase
              .from("wa_messages")
              .select("id", { count: "exact", head: true })
              .eq("conversation_id", convId)
              .contains("tool_call", { auto_reply: quick.kind });
            const alert = alreadyNotified ? null : await notifyOwnerHandover(supabase, {
              phone: from,
              profile_name: profileName,
              message: text,
              kind: quick.kind,
              conversation_id: convId,
              prospect: ownerCtx ?? await loadProspectContext(supabase, from),
            });
            if (!alreadyNotified) {
              await supabase.from("prospect_listings").update({ lifecycle_status: "interested" }).eq("phone_normalized", from);
            }
            // Cererea de analiză de venit se înregistrează la fiecare apăsare (alerta pleacă o dată).
            if (quick.kind === "owner_hotel_calc") {
              await recordOwnerHandoff(supabase, {
                kind: quick.kind, phone: from, conversationId: convId, waMessageId: waId,
                message: text, alert, alertSkipped: "alert_already_sent",
              });
            }
          } catch (e) {
            console.error("[wa-webhook] owner handover failed:", e);
          }
        }

        // Răspuns personalizat pe zonă (Admin → Răspunsuri automate pe zonă):
        // butoanele din primul mesaj + intențiile detectate din textul scris
        // de proprietar primesc răspunsul specific zonei anunțului.
        const intentMap: Record<string, string> = {
          quick_sale: "vanzare", quick_classic_rent: "clasic", quick_management: "hotelier",
          auto_real_estate: "vanzare", auto_management: "hotelier",
          auto_profit: "hotelier", auto_fee: "hotelier", auto_property_management: "hotelier",
        };
        if (quick && intentMap[quick.kind]) {
          try {
            // Zona: ultimul șablon trimis → zona anunțului din prospect_listings → generic.
            const { data: lastQ } = await supabase
              .from("wa_outbound_queue")
              .select("template_params")
              .eq("phone_normalized", from)
              .eq("status", "sent")
              .order("sent_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            const params = (lastQ?.template_params ?? []) as unknown[];
            // Zona corectată de proprietar în răspuns bate șablonul/anunțul.
            const zone = resolveOwnerZone({
              ownerCorrectedZone: extractOwnerZoneCorrection(text),
              listingZone: String((Array.isArray(params) ? params[0] : "") || ownerCtx?.zone || ""),
            }).zone;
            const { data: rules } = await supabase
              .from("wa_zone_auto_replies")
              .select("zone, message")
              .eq("intent", intentMap[quick.kind])
              .eq("enabled", true);
            const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
            const zn = norm(zone);
            // Potrivire exactă sau parțială (regula „Iosefin” prinde și „Zona Iosefin”).
            const rule = (rules ?? []).find((r: any) => {
              const rz = norm(r.zone);
              return rz && rz !== "*" && (zn === rz || zn.includes(rz) || rz.includes(zn));
            }) ?? (rules ?? []).find((r: any) => r.zone === "*");
            if (rule?.message) {
              const price = Number(ownerCtx?.price) || 0;
              const text = String(rule.message)
                .replaceAll("{zona}", zone)
                .replaceAll("{camere}", ownerCtx?.rooms ? String(ownerCtx.rooms) : "")
                .replaceAll("{pret}", price ? `${Math.round(price).toLocaleString("ro-RO")} €` : "");
              quick = { kind: `${quick.kind}_zone`, text };
            }
          } catch (e) {
            console.error("[wa-webhook] zone auto reply failed:", e);
          }
        }

        // Acordul proprietarului pentru preluarea anunțului pe realtrust.ro
        // („CONFIRM” sau vechiul „DA PUBLIC”) sau retragerea acordului („RETRAG”) — are prioritate
        // față de orice alt răspuns automat și declanșează publicarea/retragerea.
        // Fluxul cu butoane: acord valid DOAR cu un șablon recunoscut confirmat
        // (v1 sau preluare vânzare/închiriere) + butonul DA / DA / Puteți publica / E în regulă.
        // Abordarea în 2 pași (Adrian, 19 dec 2026): confirmarea de la pasul 1
        // NU e acord de publicare — trimite pasul 2 cu butoane, în fereastra
        // de 24h. Acordul contează doar după pasul 2 (buton sau text liber).
        // Refuzul oprește definitiv follow-up-ul (DNC + închiderea exactă).
        let twoStepSuppressPublish = false;
        let twoStepRefusal = false;
        // Proprietar în fluxul în doi pași, înainte de pasul 2: niciun alt
        // răspuns automat nu mai poate suprascrie pasul 2 mai jos (salut cu
        // estimare, obiecții, cerere de acord, analiză de anunț, LLM).
        let twoStepPreStep2 = false;
        // Detectarea NU mai depinde doar de ultimul rând de consimțământ:
        // rândul poate lipsi sau alt rând (alt șablon) poate fi „ultimul” —
        // exact cum a plecat varianta cu estimare la Bran Adrian, 24 dec
        // 2026. Dovezile: consimțământ, coadă trimisă sau mesaj cu șablonul
        // pasului 1 (loadTwoStepFlowState, aceeași sursă ca garda de trimitere).
        const twoStepState = await loadTwoStepFlowState(supabase, from, [convId])
          .catch(() => ({
            inTwoStepFlow: consentRow?.request_template === WA_OWNER_TWO_STEP_TEMPLATE,
            step2Sent: false,
            prospectListingId: null as string | null,
          }));
        // Zona corectată de proprietar (Artmix: „zona spitalului
        // județean”, nu Centru din anunț) se salvează în rândul unic de
        // stare și bate zona anunțului în orice mesaj viitor.
        const ownerCorrectedZone = extractOwnerZoneCorrection(text);
        // Anunțul conversației = anunțul pasului 1 (coadă/consimțământ),
        // încărcat după id. Niciodată cel mai nou anunț de pe număr:
        // Laurentiu avea garsoniera din Steaua (pasul 1) și o închiriere
        // mai nouă în Unirii, iar previzualizarea pasului 2 a arătat
        // închirierea (26 dec 2026).
        let conversationListing: {
          id: string; zone?: string | null; source_url?: string | null;
          short_code?: string | null; category?: string | null;
          rooms?: number | null; size?: number | null; price?: number | null;
          lead_score?: number | null;
        } | null = null;
        if (twoStepState.prospectListingId) {
          try {
            const { data: listing } = await supabase.from("prospect_listings")
              .select("id, zone, source_url, short_code, category, rooms, size, price, lead_score")
              .eq("id", twoStepState.prospectListingId).maybeSingle();
            conversationListing = listing ?? null;
          } catch (e) {
            console.error("[wa-webhook] conversation listing load failed:", e);
          }
        }
        const persistOwnerFlowState = async (state: string, lastEvent: string) => {
          try {
            await supabase.from("owner_flow_state").upsert({
              phone_normalized: from, state, last_event: lastEvent,
              ...(ownerCorrectedZone ? { owner_corrected_zone: ownerCorrectedZone } : {}),
              listing_zone: conversationListing?.zone ?? ownerCtx?.zone ?? null,
              prospect_listing_id: conversationListing?.id
                ?? twoStepState.prospectListingId ?? null,
              updated_at: new Date().toISOString(),
            }, { onConflict: "phone_normalized" });
          } catch (e) { console.error("[wa-webhook] owner_flow_state upsert failed:", e); }
        };
        if (twoStepState.inTwoStepFlow) {
          if (!twoStepState.step2Sent) {
            twoStepPreStep2 = true;
            twoStepSuppressPublish = true;
            const first = classifyTwoStepFirstReply(text);
            if (first === "refusal" || isClearRefusal(text)) {
              twoStepRefusal = true;
              quick = { kind: "owner_two_step_optout", text: TWO_STEP_OPT_OUT_CLOSING };
              await persistOwnerFlowState("refuz", "refuz");
            } else {
              // Confirmare, salut sau întrebare: singurul răspuns automat
              // posibil este pasul 2 aprobat, cu butoane. Întrebarea concretă
              // ajunge oricum la echipă prin alerta de întrebare de mai jos.
              // Previzualizarea NUMAI din anunțul conversației. Fără el,
              // pasul 2 nu se construiește din alt anunț: poarta comună
              // blochează cu `step2_preview_unverified` și jurnalul ridică
              // alerta, în loc să plece linkul altui anunț.
              const previewUrl = ownerOutreachPreviewUrl({
                ...(conversationListing ?? {}),
                zone: resolveOwnerZone({
                  ownerCorrectedZone, listingZone: conversationListing?.zone,
                }).zone,
                short_code: conversationListing?.short_code ?? null,
              });
              // Test 14 zile: pasul 2 curat, fără hotelier/randament.
              quick = isTakeoverTestTemplate(consentRow?.request_template)
                ? {
                    kind: "owner_two_step2",
                    text: takeoverTestStep2Message(previewUrl),
                    buttons: TAKEOVER_TEST_STEP2_BUTTONS,
                  }
                : {
                    kind: "owner_two_step2",
                    text: twoStepSecondMessage(previewUrl),
                    buttons: TWO_STEP_BUTTONS,
                  };
              if (conversationListing) {
                await persistOwnerFlowState("pas2_trimis", "pas2_trimis");
              }
            }
          } else if (classifyTwoStepSecondReply(text) === "refusal") {
            twoStepSuppressPublish = true;
            twoStepRefusal = true;
            quick = { kind: "owner_two_step_optout", text: TWO_STEP_OPT_OUT_CLOSING };
          }
        }
        const outreachConsent = ownerOutreachConsentCheck(text, consentRow?.request_template, { step2Sent: twoStepState.step2Sent });
        let publishIntent = twoStepSuppressPublish ? null : detectPublishIntent(text, { pendingConsent });
        if (!twoStepSuppressPublish && outreachConsent.status === "valid") publishIntent = "consent";
        if (outreachConsent.status === "missing_template" && !twoStepPreStep2) {
          publishIntent = null;
          quick = { kind: "owner_consent_unverified", text: OWNER_CONSENT_UNVERIFIED_ACK };
          try {
            const reserved = await reservePhoneSend(supabase, from, "owner_consent_unverified_alert", 24 * 3600 * 1000);
            const alert = reserved
              ? await notifyOwnerHandover(supabase, {
                phone: from, profile_name: profileName, message: text,
                kind: "owner_consent_unverified", conversation_id: convId,
                prospect: ownerCtx ?? await loadProspectContext(supabase, from),
              })
              : null;
            if (reserved) await markPhoneSent(supabase, from, "owner_consent_unverified_alert");
            await recordOwnerHandoff(supabase, {
              kind: "owner_consent_unverified", phone: from, conversationId: convId, waMessageId: waId,
              message: text, alert, alertSkipped: "alert_already_sent",
            });
          } catch (e) {
            console.error("[wa-webhook] unverified consent alert failed:", e);
          }
        }
        if (publishIntent) {
          const wasStop = quick?.kind === "quick_stop";
          quick = publishIntent === "consent"
            ? { kind: "publish_consent", text: PUBLISH_CONSENT_ACK }
            // STOP păstrează și blocarea mesajelor (DNC), dar confirmă eliminarea.
            : { kind: wasStop ? "quick_stop" : "publish_revoke", text: PUBLISH_REVOKE_ACK };
          try {
            if (publishIntent === "consent") {
              // Butonul DA / acordul explicit are prioritate: un DNC scris cu
              // secunde înainte în aceeași conversație (cazul Sorlea, text
              // citit greșit ca refuz + buton DA) se anulează, nu blochează
              // confirmarea. Doar DNC recent de „refuz expres”, nu unul vechi.
              try {
                const since = new Date(Date.now() - 15 * 60_000).toISOString();
                const { data: recentDnc } = await supabase.from("wa_dnc_list")
                  .select("id, phone_normalized, label, created_at")
                  .in("phone_normalized", phoneVariants(from))
                  .gte("created_at", since);
                for (const row of recentDnc ?? []) {
                  if (String(row.label ?? "") !== "refuz expres") continue;
                  await supabase.from("wa_dnc_list").delete().eq("id", row.id);
                  const ors = phoneVariants(from).flatMap((v) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(",");
                  await supabase.from("prospect_listings").update({
                    do_not_call: false, do_not_call_reason: null, do_not_call_at: null,
                    outreach_status: "replied",
                  }).or(ors).eq("do_not_call_reason", "refuz expres pe WhatsApp");
                  console.log("[wa-webhook] recent refusal DNC cleared by explicit consent", row.id);
                }
              } catch (e) { console.error("[wa-webhook] clear recent DNC failed:", e); }
            }
            const res = await handlePublishIntent(supabase, {
              phone: from,
              intent: publishIntent,
              message: text,
              supabaseUrl,
              serviceKey,
              ...(outreachConsent.status === "valid" && publishIntent === "consent"
                ? { consentId: consentRow?.id ?? null, trigger: outreachConsent.trigger, requestTemplate: consentRow?.request_template ?? undefined }
                : {}),
            });
            if (publishIntent === "revoke") {
              // Un „Nu” simplu este refuz: intră în DNC (quick_no) ca orice refuz expres.
              const plainNo = /^nu+[\s!.,]*$/i.test(text.trim());
              if (plainNo && !wasStop) quick = { kind: "quick_no", text: quick.text };
              // Confirmăm eliminarea doar dacă anunțul chiar era publicat.
              if (!(res as any).removedListing) {
                quick = { kind: quick.kind, text: PUBLISH_REVOKE_NOT_PUBLISHED_ACK };
              }
            }
            // SLA: proprietarul află că anunțul e la verificare; link-ul vine automat la publicare.
            if (res.waitingAdmin) quick = { kind: "publish_consent", text: OWNER_WAITING_ADMIN_TEXT };
          } catch (e) {
            console.error("[wa-webhook] publish consent handling failed:", e);
          }
        } else if (!twoStepPreStep2 && isConditionalConsent(text, { pendingConsent })) {
          // „Dacă nu am costuri e ok” → reconfirmare scurtă; următorul „DA” publică.
          quick = { kind: "publish_consent_reconfirm", text: PUBLISH_CONSENT_RECONFIRM_TEXT };
        }

        // Mesajul cu butoane (v1 sau preluare): retragere / vândut,
        // răspunsuri fixe la cost și obiecții, corecturi → has_custom_notes + alertă admin.
        const inOutreachFlow = isOwnerOutreachTemplate(consentRow?.request_template);
        const outreachSignals = (inOutreachFlow || ownerCtx) ? ownerOutreachReplySignals(text) : null;
        let customNotesAlerted = false;
        if (outreachSignals?.optOut) {
          try {
            const closed = outreachSignals.optOut === "sold" || outreachSignals.optOut === "unavailable";
            const variants = phoneVariants(from);
            const ors = variants.flatMap((v) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(",");
            await supabase.from("prospect_listings").update({
              outreach_status: "unsubscribed", outreach_status_at: nowIso, outreach_scheduled_at: null,
              ...(closed ? { lifecycle_status: "expired" } : {}),
            }).or(ors);
            if (closed) {
              // Anunț vândut / închiriat / indisponibil → acordul se închide și anunțul iese de pe site.
              if (!publishIntent) {
                await handlePublishIntent(supabase, { phone: from, intent: "revoke", message: text, supabaseUrl, serviceKey });
              }
              quick = { kind: "owner_listing_closed", text: OWNER_LISTING_CLOSED_ACK };
            }
          } catch (e) {
            console.error("[wa-webhook] outreach opt-out failed:", e);
          }
        } else if (!twoStepPreStep2 && inOutreachFlow && outreachSignals && !publishIntent && quick?.kind !== "publish_consent_reconfirm") {
          const objectionReply = ownerOutreachObjectionReply(outreachSignals);
          if (objectionReply && quick?.kind !== "owner_hotel_calc") {
            quick = { kind: outreachSignals.question ? "owner_outreach_question" : outreachSignals.fee ? "owner_outreach_fee" : "owner_outreach_objection", text: objectionReply };
          }
          if (outreachSignals.customNotes) {
            try {
              if (consentRow?.id) {
                await supabase.from("wa_publish_consents").update({ has_custom_notes: true }).eq("id", consentRow.id);
              }
              // Oportunitate caldă: proprietarul a răspuns cu detalii.
              await supabase.from("prospect_listings").update({ lifecycle_status: "interested" })
                .in("phone_normalized", phoneVariants(from))
                .not("lifecycle_status", "in", "(rejected,expired,posted)");
              // „Calcul Regim Hotelier” are deja alerta lui (o dată pe conversație), cu același antet.
              if (quick?.kind !== "owner_hotel_calc") {
                const alert = await notifyOwnerHandover(supabase, {
                  phone: from, profile_name: profileName, message: text,
                  kind: "owner_custom_notes", conversation_id: convId,
                  prospect: ownerCtx ?? await loadProspectContext(supabase, from),
                });
                await recordOwnerHandoff(supabase, {
                  kind: "owner_custom_notes", phone: from, conversationId: convId, waMessageId: waId,
                  message: text, alert,
                });
                customNotesAlerted = true;
              }
              if (!quick || quick.kind === "intake") quick = { kind: "owner_custom_notes", text: OWNER_CUSTOM_NOTES_ACK };
            } catch (e) {
              console.error("[wa-webhook] owner custom notes failed:", e);
            }
          }
        }

        if (twoStepRefusal) {
          quick = { kind: "owner_two_step_optout", text: TWO_STEP_OPT_OUT_CLOSING };
          try {
            const ors = phoneVariants(from).flatMap((v) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(",");
            await supabase.from("prospect_listings").update({
              outreach_status: "unsubscribed", outreach_status_at: nowIso, outreach_scheduled_at: null,
            }).or(ors);
          } catch (e) { console.error("[wa-webhook] two-step opt-out failed:", e); }
        }
        // Orice răspuns al unui proprietar din „Cozi Aprobare” ajunge pe e-mail
        // la echipă, ca acordul sau întrebarea lui să nu treacă neobservată.
        try {
          await notifyConsentReply(supabase, {
            phone: from,
            message: text,
            profileName,
            conversationId: convId,
            intent: publishIntent ?? null,
          });
        } catch (e) {
          console.error("[wa-webhook] consent reply email failed:", e);
        }

        // Test 14 zile: „Discuție 15 minute” = răspuns cald, alertă imediată
        // către Adrian cu rezumatul de 3 rânduri (preluare personală în 1 oră).
        if (/discutie 15 minute/i.test(text.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) {
          try {
            const reserved = await reservePhoneSend(supabase, from, "owner_warm_reply_alert", 24 * 3600 * 1000);
            const alert = reserved
              ? await notifyOwnerHandover(supabase, {
                phone: from, profile_name: profileName,
                message: warmReplyAlertText({
                  zone: conversationListing?.zone, category: conversationListing?.category,
                  rooms: conversationListing?.rooms, size: conversationListing?.size,
                  price: conversationListing?.price, reply: text,
                  cohort: takeoverTestCohort(conversationListing?.lead_score),
                }),
                kind: "owner_warm_reply", conversation_id: convId,
                prospect: ownerCtx ?? await loadProspectContext(supabase, from),
              })
              : null;
            if (reserved) await markPhoneSent(supabase, from, "owner_warm_reply_alert");
            await recordOwnerHandoff(supabase, {
              kind: "owner_warm_reply", phone: from, conversationId: convId, waMessageId: waId,
              message: text, alert, alertSkipped: "alert_sent_last_24h",
            });
          } catch (e) {
            console.error("[wa-webhook] warm reply alert failed:", e);
          }
        }

        // Întrebare scrisă de proprietar → alertă pe numerele de administrare
        // (cel mult una la 24h pe număr); Andrei răspunde în continuare automat.
        if (
          !customNotesAlerted &&
          (ownerCtx || isOwnerOutreachTemplate(consentRow?.request_template)) && looksLikeOwnerQuestion(text) &&
          !(quick && (OWNER_HANDOVER_KINDS.has(quick.kind) || /^(publish_|quick_no|quick_stop)/.test(quick.kind)))
        ) {
          try {
            const reserved = await reservePhoneSend(supabase, from, "owner_question_alert", 24 * 3600 * 1000);
            const alert = reserved
              ? await notifyOwnerHandover(supabase, {
                phone: from, profile_name: profileName, message: text,
                kind: "owner_question", conversation_id: convId, prospect: ownerCtx ?? await loadProspectContext(supabase, from),
              })
              : null;
            if (reserved) await markPhoneSent(supabase, from, "owner_question_alert");
            await recordOwnerHandoff(supabase, {
              kind: "owner_question", phone: from, conversationId: convId, waMessageId: waId,
              message: text, alert, alertSkipped: "alert_sent_last_24h",
            });
          } catch (e) {
            console.error("[wa-webhook] owner question alert failed:", e);
          }
        }

        // Salut simplu („Bună ziua”, „Salut”) → răspuns scurt și prietenos, fără blocul DA/NU/RETRAG.
        // Doar pentru proprietarii cu anunț în baza noastră (clienții rămân pe fluxul lor).
        const greetingOnly = !twoStepPreStep2 && !!outboundCount && !!latestListing && !publishIntent && isSimpleGreeting(text);
        if (greetingOnly && !isSafetyReply) {
          quick = { kind: "friendly_greeting", text: ownerGreetingReply(latestListing) };
        }

        // Cererea de acord a fost pregătită din Admin, dar fereastra de 24h era
        // închisă → punem întrebarea acum, la primul răspuns al proprietarului.
        if (!greetingOnly && !publishIntent && !isClearRefusal(text) && !/^\s*stop\b/i.test(text) && (!quick || quick.kind === "intake")) {
          try {
            const { data: pending } = await supabase
              .from("wa_publish_consents")
              .select("id, prospect_listing_id, notes")
              .eq("phone_normalized", from)
              .eq("status", "requested")
              .is("revoked_at", null)
              .limit(1)
              .maybeSingle();
            if (pending && pending.notes !== "question_sent") {
              const { data: pr } = await supabase
                .from("prospect_listings")
                .select("title, zone, rooms, source_url, short_code")
                .eq("id", pending.prospect_listing_id ?? "")
                .maybeSingle();
              quick = {
                kind: "publish_consent_request",
                text: publishConsentRequestText({ ...pr, safeDirect: true }),
              };
              await supabase
                .from("wa_publish_consents")
                .update({ notes: "question_sent" })
                .eq("id", pending.id);
            }
          } catch (e) {
            console.error("[wa-webhook] pending consent question failed:", e);
          }
        }

        // Primul răspuns după mesajul de prospectare premium:
        // dacă nu există încă nicio cerere de acord, o creăm și punem automat
        // întrebarea „CONFIRM”, ca Andrei să nu mai scrie manual.
        if (
          !greetingOnly && !publishIntent && outboundCount && !isClearRefusal(text) && !/^\s*stop\b/i.test(text) && !/[?]|comision|costuri|pret/i.test(text) && !String(quick?.kind ?? "").startsWith("owner_") &&
          quick?.kind !== "quick_no" && quick?.kind !== "quick_stop" &&
          quick?.kind !== "publish_consent_request"
        ) {
          try {
            const { count: existing } = await supabase
              .from("wa_publish_consents")
              .select("id", { count: "exact", head: true })
              .eq("phone_normalized", from);
            const { data: pr } = await supabase
              .from("prospect_listings")
              .select("id, title, zone, rooms, source_url, short_code")
              .eq("phone_normalized", from)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (!existing && pr?.id) {
              const { error: insErr } = await supabase.from("wa_publish_consents").insert({
                phone_normalized: from,
                prospect_listing_id: pr.id,
                status: "requested",
                requested_at: new Date().toISOString(),
                source: "whatsapp",
                notes: "question_sent",
              });
              if (!insErr) {
                quick = {
                  kind: "publish_consent_request",
                  text: publishConsentRequestText({ ...pr, safeDirect: true }),
                };
              } else {
                console.error("[wa-webhook] auto consent request insert failed:", insErr);
              }
            }
          } catch (e) {
            console.error("[wa-webhook] auto consent request failed:", e);
          }
        }
        // Bot „Analizează anunțul meu”: un link Storia/OLX/Publi24/Imobiliare.ro
        // în mesaj → confirmare imediată + estimarea trimisă separat (~1 min).
        const listingLink = text.match(/https:\/\/(?:www\.)?[^\s/]*(?:storia|olx|publi24|imobiliare)\.ro\/\S+/i)?.[0];
        if (!twoStepPreStep2 && listingLink && !publishIntent && !isClearRefusal(text) && quick?.kind !== "quick_stop" && quick?.kind !== "quick_no") {
          quick = { kind: `listing_analysis_ack_${Date.now()}`, text: "Mulțumim! Analizăm anunțul acum — în aproximativ un minut vă trimitem aici scorul, spațiul de negociere și prețul țintă." };
          fetch(`${supabaseUrl}/functions/v1/wa-listing-analysis`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey}`, "x-internal-secret": Deno.env.get("WA_ANDREI_INTERNAL_SECRET") || "" },
            body: JSON.stringify({ conversation_id: convId, url: listingLink.replace(/[).,]+$/, ""), phone: from, detailed: /evaluare\s+detaliat/i.test(text) }),
          }).catch((e) => console.error("[wa-webhook] listing analysis failed:", e));
        }



        // Nu repetăm același răspuns automat la fiecare mesaj: dacă exact acest
        // răspuns a plecat în ultimele 6 ore, lăsăm discuția pe mâna agentului.
        if (
          quick && quick.kind !== "quick_no" && quick.kind !== "quick_stop" && quick.kind !== "owner_listing_closed" &&
          quick.kind !== "publish_consent" && quick.kind !== "publish_revoke" &&
          quick.kind !== "owner_two_step2" && quick.kind !== "owner_two_step_optout"
        ) {
          try {
            const sixHoursAgo = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
            const { count: repeated } = await supabase
              .from("wa_messages")
              .select("id", { count: "exact", head: true })
              .eq("conversation_id", convId)
              .eq("direction", "outbound")
              .gte("created_at", sixHoursAgo)
              .contains("tool_call", { auto_reply: quick.kind });
            if (repeated) quick = null;
          } catch (e) {
            console.error("[wa-webhook] auto-reply dedupe check failed:", e);
          }
        }
        // Cu agentul AI activ, răspunsurile pe cuvinte-cheie (client_*/auto_*) nu mai
        // pleacă: au produs greșeli grave (proprietari tratați drept clienți, cifra
        // din meniu luată drept zonă, textul clientului repetat). Rămân doar cele de
        // siguranță/proces (acord, retragere, STOP, NU, butoane, predări).
        if (quick && agentEnabledEarly && /^(client_|auto_)/.test(quick.kind)) quick = null;
        if ((isClearRefusal(text) || /^\s*stop\b/i.test(text)) && quick?.kind !== "owner_two_step_optout") {
          quick = { kind: /^\s*stop\b/i.test(text) ? "quick_stop" : "quick_no", text: "Am înțeles. Nu vă mai contactăm. O zi frumoasă!" };
          conversationsToReply.delete(convId);
          intakeConversations.delete(convId);
        }
        if (agencyContact) {
          // Agenție: niciun răspuns automat și nici agentul AI.
          quick = null;
          conversationsToReply.delete(convId);
          intakeConversations.delete(convId);
        } else if (quick) {
          // Răspuns la butoanele din primul mesaj → trimitem imediat răspunsul
          // potrivit, independent de regula de 3 ore, ca discuția să continue.
          const previousQuick = quickReplyConversations.get(convId);
          if (!previousQuick || !["quick_no", "quick_stop", "owner_listing_closed", "owner_two_step_optout"].includes(previousQuick.kind)) {
            quickReplyConversations.set(convId, { phone: from, ...quick });
          }
        } else if (!outboundCount) {
          intakeConversations.set(convId, from);
        } else {
          conversationsToReply.add(convId);
        }

        // Linkul chatului, o singură dată, către clientul cu e-mail cunoscut.
        try {
          await notifyClientChatLink(supabase, { phone: from, conversation_id: convId });
        } catch (e) {
          console.error("[wa-webhook] client chat link email failed:", e);
        }


        // Marchează în coada outbound primul răspuns primit de la acest număr
        // și transformă răspunsul în lead (salvat în Admin + trimis în Make.com).
        try {
          const { data: pendingReply } = await supabase
            .from("wa_outbound_queue")
            .select("id, template_name, prospect_listing_id, source")
            .eq("phone_normalized", from)
            .in("status", ["sent"])
            .is("replied_at", null)
            .order("sent_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          // Doar un mesaj scris efectiv de proprietar (text / buton / răspuns
          // interactiv cu conținut) creează lead; reacțiile, ecourile și
          // evenimentele de sistem nu.
          const isRealUserText =
            ["text", "button", "interactive"].includes(type) && text.trim().length > 0 && !msg.errors;
          if (pendingReply?.id && isRealUserText) {
            await supabase
              .from("wa_outbound_queue")
              .update({ status: "replied", replied_at: nowIso })
              .eq("id", pendingReply.id);

            // Lead din răspunsul la șablonul de prim contact
            const { data: existingLead } = await supabase
              .from("leads")
              .select("id, email, lead_score, simulation_data, crm_status")
              .eq("whatsapp_number", from)
              .eq("source", "whatsapp_reply")
              .limit(1)
              .maybeSingle();

            let leadId: string | null = existingLead?.id ?? null;
            // Starea în doi pași pleacă pe lead: notificarea și reminderul
            // nu mai cer contactare când pasul 2 pleacă automat / e refuz.
            const twoStepState = ownerTwoStepLeadState(quick?.kind, nowIso);
            const details = extractWaLeadDetails(text);
            const bonus = waEngagementBonus(details);

            if (leadId) {
              // Lead existent: completăm datele noi și aplicăm doar diferența de bonus.
              const prevSim = (existingLead?.simulation_data ?? {}) as Record<string, unknown>;
              const applied = Number(prevSim.wa_engagement_bonus ?? 0) || 0;
              const merged = {
                ...prevSim,
                ...waSimulationFields(details, text),
                ...(twoStepState ? { owner_two_step: twoStepState } : {}),
              };
              const finalBonus = Math.max(applied, bonus);
              merged.wa_engagement_bonus = finalBonus;
              const upd: Record<string, unknown> = { simulation_data: merged };
              if (twoStepState && (!existingLead?.crm_status || existingLead.crm_status === "nou_necontactat")) {
                upd.crm_status = leadNotificationState(merged).crmStatus;
              }
              if (!existingLead?.email && details.email) upd.email = details.email;
              if (finalBonus > applied) {
                const score = Math.min(100, Number(existingLead?.lead_score ?? 0) + finalBonus - applied);
                upd.lead_score = score;
                upd.lead_grade = gradeForScore(score);
                upd.scored_at = nowIso;
              }
              const { error: uErr } = await supabase.from("leads").update(upd).eq("id", leadId);
              if (uErr) console.error("[wa-webhook] lead enrich failed:", uErr);
            }

            if (!leadId) {
              let area = 0;
              let propType = "necunoscut";
              let listingName: string | null = null;
              let listingLabel = "";
              if (pendingReply.prospect_listing_id) {
                const { data: pl } = await supabase
                  .from("prospect_listings")
                  .select("size, rooms, prospect_type, contact_name, title, zone, price, currency")
                  .eq("id", pendingReply.prospect_listing_id)
                  .maybeSingle();
                area = Number(pl?.size ?? 0) || 0;
                propType = pl?.prospect_type
                  ? String(pl.prospect_type)
                  : (pl?.rooms ? `${pl.rooms} camere` : "necunoscut");
                listingName = pl?.contact_name ?? null;
                listingLabel = [pl?.title, pl?.zone, pl?.price ? `${pl.price} ${pl?.currency ?? "EUR"}` : null]
                  .filter(Boolean).join(" · ");
              }
              // Scorul e calculat de trigger la inserare; bonusul WhatsApp e citit din simulation_data.
              const { data: newLead, error: leadErr } = await supabase
                .from("leads")
                .insert({
                  name: profileName || listingName || `Client WhatsApp ${from}`,
                  whatsapp_number: from,
                  source: "whatsapp_reply",
                  message: listingLabel ? `[Anunț: ${listingLabel}] ${text}` : text,
                  property_area: area,
                  property_type: propType,
                  ...(details.email ? { email: details.email } : {}),
                  ...(twoStepState
                    ? { crm_status: leadNotificationState({ owner_two_step: twoStepState }).crmStatus }
                    : {}),
                  simulation_data: {
                    ...waSimulationFields(details, text),
                    wa_engagement_bonus: bonus,
                    ...(twoStepState ? { owner_two_step: twoStepState } : {}),
                  },
                })
                .select("id")
                .maybeSingle();
              if (leadErr) console.error("[wa-webhook] lead insert failed:", leadErr);
              leadId = newLead?.id ?? null;
            }

            if (leadId) {
              await supabase.from("wa_outbound_queue")
                .update({ lead_id: leadId })
                .eq("id", pendingReply.id);
            }

            // Actualizează starea prospectului în Admin: a răspuns → interesat
            if (pendingReply.prospect_listing_id) {
              const { error: plErr } = await supabase
                .from("prospect_listings")
                .update({ lifecycle_status: "interested" })
                .eq("id", pendingReply.prospect_listing_id)
                .in("lifecycle_status", ["new", "scoring", "calling", "callback", "to_review"]);
              if (plErr) console.error("[wa-webhook] prospect status update failed:", plErr);

              // Fereastra de 24h e deschisă acum → cerem direct acordul de publicare,
              // fără aprobare intermediară. Nu pentru refuz/STOP, nici dacă acordul e deja cerut.
              const NEGATIVE = /\b(stop|nu|nu,? mul[țt]umesc|nu sunt interesat|dezabonare|nu ma intereseaz|v[âa]ndut|[îi]nchiriat)\b/i;
              if (pendingReply.source !== "publish_consent_request" && !NEGATIVE.test(text || "")) {
                try {
                  const { data: existingConsent } = await supabase
                    .from("wa_publish_consents")
                    .select("id")
                    .eq("prospect_listing_id", pendingReply.prospect_listing_id)
                    .limit(1)
                    .maybeSingle();
                  if (!existingConsent) {
                    const { data: cronSecret } = await supabase.rpc("get_cron_reconcile_secret");
                    // Mică pauză ca cererea să ajungă după răspunsul lui Andrei.
                    const task = new Promise((r) => setTimeout(r, 8000)).then(() =>
                      fetch(`${supabaseUrl}/functions/v1/wa-request-publish-consent`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json", "x-cron-secret": String(cronSecret ?? "") },
                        body: JSON.stringify({ prospect_ids: [pendingReply.prospect_listing_id] }),
                      })
                    ).catch((e) => console.error("[wa-webhook] auto consent request failed:", e));
                    // deno-lint-ignore no-explicit-any
                    (globalThis as any).EdgeRuntime?.waitUntil?.(task);
                  }
                } catch (e) {
                  console.error("[wa-webhook] auto consent check failed:", e);
                }
              }
            }

            const relay = await relayToMake("wa_inbound_lead", {
              lead_id: leadId,
              queue_id: pendingReply.id,
              template_name: pendingReply.template_name,
              prospect_listing_id: pendingReply.prospect_listing_id,
              phone: from,
              profile_name: profileName,
              conversation_id: convId,
              reply_text: text,
              replied_at: nowIso,
            });

            // Backupul pe e-mail către agent a plecat deja la primirea mesajului.


            // Jurnal pentru tabul „Lead-uri Make” din Admin.
            await supabase.from("make_lead_events").insert({
              direction: "outbound",
              event: "wa_inbound_lead",
              lead_id: leadId,
              prospect_listing_id: pendingReply.prospect_listing_id,
              conversation_id: convId,
              phone_normalized: from,
              message: text,
              status: relay.ok ? "sent" : (relay.skipped ? "make_not_configured" : "failed"),
              error: relay.ok ? null : (relay.error || relay.skipped || "make_failed"),
              payload: {
                queue_id: pendingReply.id,
                template_name: pendingReply.template_name,
                profile_name: profileName,
                relay,
              },
            });
          }

        } catch (e) {
          console.error("[wa-webhook] queue reply mark failed:", e);
        }
      }

      // ── Status callbacks (sent / delivered / read / failed) ────────────────
      for (const st of value?.statuses || []) {
        const waId = st?.id;
        const state = String(st?.status || "");
        if (!waId || !state) continue;
        // Persist even an early callback arriving before the send response is saved.
        await supabase.rpc("record_calculator_wa_receipt", {
          p_message_id: waId, p_status: state,
          p_error: state === "failed" ? JSON.stringify(st?.errors ?? []).slice(0, 500) : null,
        });
        const tsIso = st?.timestamp
          ? new Date(Number(st.timestamp) * 1000).toISOString()
          : new Date().toISOString();

        const patch: Record<string, unknown> = {};
        if (state === "delivered") patch.delivered_at = tsIso;
        else if (state === "read") patch.read_at = tsIso;
        const undeliverable = shouldReleaseFirstContactClaimOnDeliveryStatus(state, st?.errors);
        if (state === "failed") {
          patch.status = "failed";
          patch.last_error = `${undeliverable ? "undeliverable_131026" : "meta_status_failed"}: ${JSON.stringify(st?.errors ?? {}).slice(0, 400)}`;
          // 131026: fără alertă pe e-mail, rămâne doar în raportul Admin.
          if (undeliverable) patch.alerted_at = new Date().toISOString();
        }
        if (!Object.keys(patch).length) continue;

        // 131026 = număr fără WhatsApp / nelivrabil → blocăm orice contact viitor.
        if (undeliverable && st?.recipient_id) {
          // Păstrăm formatul cu „+” folosit de toate verificările DNC din sistem
          // (worker, follow-up, auto-offer) — altfel blocajul nu ar fi recunoscut.
          const phoneDigits = String(st.recipient_id).replace(/\D/g, "");
          const phone = `+${phoneDigits}`;
          try {
            await supabase.from("wa_dnc_list").upsert({
              phone_normalized: phone,
              label: "fără WhatsApp / nelivrabil",
              reason: "Meta 131026 — Message undeliverable",
            }, { onConflict: "phone_normalized" });
            await supabase.from("wa_outbound_queue")
              .update({ status: "cancelled", last_error: "undeliverable_131026: număr fără WhatsApp" })
              .in("phone_normalized", [phone, phoneDigits])
              .eq("status", "pending");
            // Mesajul nu a ajuns niciodată la proprietar, deci claim-ul
            // contorului comun de prim contact se eliberează (decizie
            // Adrian, 21 dec 2026) — altfel plafonul de 10/zi se consumă
            // pe numere fără WhatsApp. Numărul rămâne marcat DNC mai sus,
            // deci eliberarea nu poate produce un al doilea contact.
            const { data: queueRow } = await supabase.from("wa_outbound_queue")
              .select("id, source")
              .eq("wa_message_id", waId)
              .maybeSingle();
            if (queueRow && isFirstContactSource(queueRow.source)) {
              const { data: released, error: releaseErr } = await supabase.rpc(
                "release_owner_first_contact",
                { p_phone: phone, p_queue_id: queueRow.id },
              );
              if (releaseErr) {
                console.error("[wa-webhook] 131026 claim release failed:", releaseErr);
              } else {
                console.log(`[wa-webhook] 131026 first-contact claim released=${released === true} queue=${queueRow.id}`);
              }
            } else if (!queueRow) {
              // Callback sosit înainte ca worker-ul să salveze wa_message_id
              // pe rândul din coadă: eliberăm claim-ul direct pe număr,
              // doar cel încă „claimed” (service role, ca restul webhook-ului).
              const { error: releaseErr } = await supabase
                .from("owner_first_contact_claims")
                .delete()
                .eq("phone_normalized", phone)
                .eq("status", "claimed");
              if (releaseErr) {
                console.error("[wa-webhook] 131026 claim release (early callback) failed:", releaseErr);
              }
            }
          } catch (e) {
            console.error("[wa-webhook] 131026 block failed:", e);
          }
        }

        // Un eșec raportat de Meta nu trebuie să șteargă starea „replied”
        // (clientul a răspuns deja) — altfel lead-ul dispare din rapoarte.
        let stUpdate = supabase
          .from("wa_outbound_queue")
          .update(patch)
          .eq("wa_message_id", waId);
        if (state === "failed") stUpdate = stUpdate.in("status", ["pending", "sending", "sent"]);
        const { error: qErr } = await stUpdate;
        if (qErr) console.error("[wa-webhook] status update failed:", qErr);
        // „read” implică livrarea: dacă Meta nu a trimis separat „delivered”,
        // completăm data livrării ca mesajul să intre în „Livrate (confirmat Meta)”.
        if (state === "read") {
          await supabase.from("wa_outbound_queue")
            .update({ delivered_at: tsIso })
            .eq("wa_message_id", waId)
            .is("delivered_at", null);
        }
        console.log(`[wa-webhook] status ${state} for ${waId}${state === "failed" ? ` errors=${JSON.stringify(st?.errors ?? [])}` : ""}`);
        // Mesajele de inspecție (admin) nu stau în coadă: notăm eșecul pe inspecție, ca să fie vizibil.
        if (state === "failed") {
          await supabase.from("listing_inspections")
            .update({ error: `wa_status_failed: ${JSON.stringify(st?.errors ?? []).slice(0, 380)}` })
            .eq("wa_message_id", waId);
        }

        // Alertele pentru investitori: statusul real Meta pe livrare.
        {
          const ip: Record<string, unknown> = {};
          if (state === "delivered") { ip.status = "delivered"; ip.delivered_at = tsIso; }
          if (state === "read") { ip.status = "read"; ip.read_at = tsIso; }
          if (state === "failed") { ip.status = "failed"; ip.error = `meta_status_failed: ${JSON.stringify(st?.errors ?? []).slice(0, 380)}`; }
          if (Object.keys(ip).length) {
            await supabase.from("investor_alert_deliveries").update(ip).eq("wa_message_id", waId);
            if (state === "read") {
              await supabase.from("investor_alert_deliveries").update({ delivered_at: tsIso }).eq("wa_message_id", waId).is("delivered_at", null);
            }
          }
        }

        // Aceeași confirmare se salvează și pe mesaj, ca să vedem în Admin
        // starea reală (trimis / livrat / citit) pentru fiecare mesaj trimis,
        // nu doar pentru cele plecate din coadă.
        const msgPatch: Record<string, unknown> = { delivery_status: state };
        if (state === "delivered") msgPatch.delivered_at = tsIso;
        if (state === "read") { msgPatch.read_at = tsIso; msgPatch.delivered_at = tsIso; }
        if (state === "failed") {
          msgPatch.error = `meta_status_failed: ${JSON.stringify(st?.errors ?? {}).slice(0, 400)}`;
        }
        const { error: mErr } = await supabase
          .from("wa_messages")
          .update(msgPatch)
          .eq("wa_message_id", waId);
        if (mErr) console.error("[wa-webhook] message status update failed:", mErr);
        // Cazul George (30 dec 2026): închiderea de refuz livrată/citită
        // confirmă singură anomalia blocked_without_step2 rămasă deschisă.
        if (state === "delivered" || state === "read") {
          await autoAckBlockedWithoutStep2OnRefusalDelivery(supabase, waId, state);
        }
      }
    }
  }


  /** Numerele care au cerut să nu mai fie contactate nu primesc mesaje automate. */
  const isBlockedConv = async (convId: string): Promise<boolean> => {
    try {
      const { data: c } = await supabase
        .from("wa_conversations").select("phone_normalized").eq("id", convId).maybeSingle();
      if (!c?.phone_normalized) return false;
      const { data: d } = await supabase
        .from("wa_dnc_list").select("id").in("phone_normalized", phoneVariants(c.phone_normalized)).limit(1).maybeSingle();
      return !!d;
    } catch {
      return true;
    }
  };

  const { data: agentSettings } = await supabase
    .from("wa_agent_settings")
    .select("enabled")
    .eq("id", 1)
    .maybeSingle();
  const agentEnabled = !!agentSettings?.enabled;

  // Răspunsurile pregătite (vizionare, comision, preț, obiecții, butoane, calificare)
  // se trimit MEREU exact, chiar dacă agentul AI e activ. AI-ul răspunde doar
  // la mesajele pentru care nu există un răspuns pregătit — altfel ar da
  // răspunsuri generice („căutați cazare?") la obiecții clare.

  // Răspuns automat la butoanele din primul mesaj (vânzare / administrare / refuz).
  for (const [convId, quick] of quickReplyConversations) {
    if (quick.kind === "quick_no" || quick.kind === "quick_stop" || quick.kind === "owner_listing_closed" || quick.kind === "owner_two_step_optout") {
      try {
        await supabase.from("wa_dnc_list").upsert({
          phone_normalized: quick.phone,
          label: quick.kind === "owner_listing_closed" ? "anunț închis" : "refuz expres",
          reason: quick.kind === "owner_listing_closed"
            ? "proprietarul a confirmat pe WhatsApp că anunțul nu mai e valabil (vândut / închiriat)"
            : "clientul a refuzat expres pe WhatsApp (buton „Nu, mulțumesc” sau STOP)",
        }, { onConflict: "phone_normalized" });
      } catch (e) {
        console.error("[wa-webhook] dnc upsert failed:", e);
      }
      // Refuz clar → prospectul trece în „Retras / DNC” pe toate canalele (inclusiv apeluri).
      try {
        const variants = phoneVariants(quick.phone);
        const ors = variants.flatMap((v) => [`phone_normalized.eq.${v}`, `contact_phone.eq.${v}`]).join(",");
        await supabase.from("prospect_listings").update({
          do_not_call: true,
          do_not_call_reason: quick.kind === "owner_listing_closed" ? "anunț vândut / indisponibil (WhatsApp)" : "refuz expres pe WhatsApp",
          do_not_call_at: new Date().toISOString(),
          lifecycle_status: quick.kind === "owner_listing_closed" ? "expired" : "rejected",
        }).or(ors);
      } catch (e) {
        console.error("[wa-webhook] prospect dnc mark failed:", e);
      }
    } else if (await isBlockedConv(convId)) {
      // Consimțământ acordat dar confirmarea blocată de DNC = anomalie
      // automată (cazul Sorlea), nu tăcere.
      if (quick.kind === "publish_consent") {
        await logWaDecision(supabase, {
          conversationId: convId, phone: quick.phone, route: "wa-andrei-webhook",
          classification: "consent", decision: "alert",
          reasonCode: "consent_granted_blocked_dnc", autoKind: quick.kind,
          messageText: quick.text, hasDnc: true,
        }).catch((e) => console.error("[wa-webhook] consent anomaly failed:", e));
      }
      continue; // număr în lista de excludere → răspunde doar un coleg
    }
    fetch(`${supabaseUrl}/functions/v1/wa-andrei-send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${serviceKey}`,
        "x-internal-secret": internalSecret,
      },
      body: JSON.stringify({ conversation_id: convId, text: quick.text, auto_kind: quick.kind, ...(quick.buttons ? { buttons: quick.buttons } : {}) }),
    }).catch((e) => console.error("[wa-webhook] quick reply send failed:", e));
  }

  // Auto-reply de calificare la prima interacțiune (fire-and-forget)
  for (const [convId, convPhone] of intakeConversations) {
    if (await isBlockedConv(convId)) continue;
    const ctx = await loadProspectContext(supabase, convPhone);
    fetch(`${supabaseUrl}/functions/v1/wa-andrei-send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${serviceKey}`,
        "x-internal-secret": internalSecret,
      },
      body: JSON.stringify({ conversation_id: convId, text: buildIntakeMessage(ctx), auto_kind: "intake" }),
    }).catch((e) => console.error("[wa-webhook] intake send failed:", e));
  }

  // Mesajele următoare: dacă agentul AI e activ, răspunde el. Dacă e oprit,
  // trimitem o confirmare automată, ca niciun client să nu rămână fără răspuns
  // până intervine un coleg (o singură confirmare la 3 ore per conversație).


  for (const convId of conversationsToReply) {
    if (agentEnabled) {
      if (await isBlockedConv(convId)) continue;
      fetch(`${supabaseUrl}/functions/v1/wa-andrei-reply`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${serviceKey}`,
          "x-internal-secret": internalSecret,
        },
        body: JSON.stringify({ conversation_id: convId }),
      }).catch((e) => console.error("[wa-webhook] reply invoke failed:", e));
      continue;
    }

    try {
      const threeHoursAgo = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
      const { count: recentAck } = await supabase
        .from("wa_messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", convId)
        .eq("direction", "outbound")
        .gte("created_at", threeHoursAgo);
      if (recentAck) continue;
      if (await isBlockedConv(convId)) continue;

      fetch(`${supabaseUrl}/functions/v1/wa-andrei-send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${serviceKey}`,
          "x-internal-secret": internalSecret,
        },
        body: JSON.stringify({ conversation_id: convId, text: ACK_MESSAGE, auto_kind: "ack" }),
      }).catch((e) => console.error("[wa-webhook] ack send failed:", e));
    } catch (e) {
      console.error("[wa-webhook] ack check failed:", e);
    }
  }


  return new Response("EVENT_RECEIVED", { status: 200 });
});
