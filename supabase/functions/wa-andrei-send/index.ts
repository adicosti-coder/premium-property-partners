// wa-andrei-send — trimite mesaje WhatsApp via Meta Cloud API.
// Apelanți: serverul intern (x-internal-secret) sau adminul autentificat din
// inbox-ul Andrei WhatsApp (JWT rol admin) — browserul nu are secretul intern,
// deci fără calea admin trimiterea din inbox dădea mereu 403. Internal-only: cere header x-internal-secret === WA_ANDREI_INTERNAL_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2";
import { WA_PHONE_NUMBER_ID } from "../_shared/waConfig.ts";
import { fetchWithRetry } from "../_shared/fetchRetry.ts";
import { toWaDigits, reservePhoneSend, markPhoneSent } from "../_shared/waPhone.ts";
import { checkAutoSend } from "../_shared/waAutoSendGuard.ts";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { isVerifiedAdminManual } from "../_shared/waExitGuard.ts";
import { logWaDecision, normalizeSentButtons } from "../_shared/waDecisionLog.ts";
import { OWNER_APPROVED_MESSAGE_KIND, OWNER_CORRECTION_KIND } from "../_shared/ownerTwoStepGuard.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function timingSafeEq(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const internalSecret = Deno.env.get("WA_ANDREI_INTERNAL_SECRET") || "";
  const provided = req.headers.get("x-internal-secret") || "";
  const isInternal = !!internalSecret && timingSafeEq(internalSecret, provided);
  // Manual adevărat doar cu om autentificat ca Admin, verificat aici,
  // server-side. Apelul intern (automatizare) nu devine manual prin flagul
  // `manual: true` din cerere (24 dec 2026).
  let adminUserId: string | null = null;
  if (!isInternal) {
    const auth = await requireAdmin(req, corsHeaders);
    if (!auth.ok) {
      return auth.response ?? new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    adminUserId = auth.userId ?? null;
  }

  const accessToken = Deno.env.get("META_PERMANENT_TOKEN") || Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const phoneNumberId = WA_PHONE_NUMBER_ID;
  if (!accessToken || !phoneNumberId) {
    return new Response(JSON.stringify({ error: "WhatsApp credentials not configured" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  let body: {
    conversation_id?: string;
    text?: string;
    template_name?: string;
    template_params?: string[];
    template_language?: string;
    /** Marcaj opțional: mesajul a plecat automat (răspuns automat), nu de la agent. */
    auto_kind?: string;
    /** Cerere de trimitere manuală; contează doar cu Admin autentificat. */
    manual?: boolean;
    /** Butoane rapide interactive (fereastra de 24h; max 3, titlu max 20 de caractere). */
    buttons?: { id: string; title: string }[];
  } = {};
  try { body = await req.json(); } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const conversationId = (body.conversation_id || "").trim();
  if (!conversationId) {
    return new Response(JSON.stringify({ error: "conversation_id required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: conv, error: convErr } = await supabase
    .from("wa_conversations")
    .select("id, phone_normalized, window_expires_at")
    .eq("id", conversationId)
    .maybeSingle();

  if (convErr || !conv) {
    return new Response(JSON.stringify({ error: "Conversation not found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Anti-spam: orice mesaj care nu e al unui Admin uman autentificat trece
  // prin poarta comună (DNC, refuz, garda doi pași, ritm), chiar dacă
  // cererea poartă `manual: true`.
  const isManualHuman = isVerifiedAdminManual({ manualFlag: body.manual, adminUserId });
  const isAutomated = !isManualHuman;
  if (isAutomated) {
    const guard = await checkAutoSend(supabase, {
      phone: conv.phone_normalized,
      kind: body.auto_kind || null,
      template: body.template_name || null,
      // Textul și butoanele contează pentru garda fluxului în doi pași:
      // pasul 2 fără butoanele aprobate sau cu alt text e blocat aici.
      text: body.text || null,
      buttons: body.buttons || null,
    });
    if (!guard.allowed) {
      console.log(`[wa-andrei-send] auto blocked conv=${conversationId} kind=${body.auto_kind || body.template_name} reason=${guard.reason}`);
      // Jurnalul de decizii: blocarea se vede în Admin, cu motivul în română,
      // și ridică alertă dacă pasul 2 aprobat nu a plecat (24 dec 2026).
      await logWaDecision(supabase, {
        conversationId, phone: conv.phone_normalized, route: "wa-andrei-send",
        decision: "blocked", reasonCode: guard.reason,
        autoKind: body.auto_kind || null, templateName: body.template_name || null,
        messageText: body.text || null, buttons: body.buttons || null,
        windowExpiresAt: conv.window_expires_at, awaitingReply: true,
      });
      return new Response(JSON.stringify({ error: "auto_send_blocked", reason: guard.reason, skipped: true }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
  }

  const now = Date.now();
  const windowOpen = conv.window_expires_at && new Date(conv.window_expires_at).getTime() > now;
  const useTemplate = !!body.template_name;

  if (!useTemplate && !windowOpen) {
    await supabase.from("wa_conversations")
      .update({ status: "awaiting_human", handoff_reason: "outside_24h_window_no_template" })
      .eq("id", conversationId);
    await supabase.from("wa_messages").insert({
      conversation_id: conversationId,
      direction: "outbound",
      role: "system",
      content: "[skipped: outside 24h window, no template]",
      error: "outside_24h_window_no_template",
    });
    await logWaDecision(supabase, {
      conversationId, phone: conv.phone_normalized, route: "wa-andrei-send",
      decision: "blocked", reasonCode: "outside_24h_window_no_template",
      autoKind: body.auto_kind || null, templateName: body.template_name || null,
      messageText: body.text || null, buttons: body.buttons || null,
      windowExpiresAt: conv.window_expires_at, awaitingReply: true,
    });
    return new Response(JSON.stringify({ error: "outside_24h_window_no_template" }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Meta: E.164 doar cifre, 40XXXXXXXXX (fără +, spații, 0040 sau 07).
  const toNumber = toWaDigits(conv.phone_normalized) ?? String(conv.phone_normalized).replace(/\D/g, "");

  let waBody: Record<string, unknown>;
  if (useTemplate) {
    waBody = {
      messaging_product: "whatsapp",
      to: toNumber,
      type: "template",
      template: {
        name: body.template_name,
        language: { code: body.template_language || "ro" },
        ...(body.template_params && body.template_params.length > 0
          ? {
              components: [{
                type: "body",
                parameters: body.template_params.map((p) => ({ type: "text", text: p })),
              }],
            }
          : {}),
      },
    };
  } else if (Array.isArray(body.buttons) && body.buttons.length > 0) {
    // Mesaj interactiv cu butoane rapide (pasul 2 al abordării în 2 pași).
    waBody = {
      messaging_product: "whatsapp",
      to: toNumber,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: body.text || "" },
        action: {
          buttons: body.buttons.slice(0, 3).map((b) => ({
            type: "reply",
            reply: { id: String(b.id).slice(0, 256), title: String(b.title).slice(0, 20) },
          })),
        },
      },
    };
  } else {
    waBody = {
      messaging_product: "whatsapp",
      to: toNumber,
      type: "text",
      text: { preview_url: false, body: body.text || "" },
    };
  }

  const { data: lastInbound } = await supabase.from("wa_messages").select("id")
    .eq("conversation_id", conversationId).eq("direction", "inbound").order("created_at", { ascending: false }).limit(1).maybeSingle();
  // Corecția aprobată are rezervarea ei, o singură dată per conversație:
  // rezervarea automată per inbound e deja consumată de pasul 2, iar fără
  // cheia separată corecția ar fi blocată ca duplicat deși garda o permite.
  const reservationKind = isManualHuman ? `manual:${conversationId}:${body.text ?? body.template_name}`
    : body.auto_kind === OWNER_CORRECTION_KIND
      ? `auto:${OWNER_CORRECTION_KIND}:${conversationId}`
      : body.auto_kind === OWNER_APPROVED_MESSAGE_KIND
        ? `auto:${OWNER_APPROVED_MESSAGE_KIND}:${conversationId}:${body.text ?? ""}`
      : `auto:${conversationId}:${lastInbound?.id ?? new Date().toISOString().slice(0, 10)}`;
  if (!await reservePhoneSend(supabase, conv.phone_normalized, reservationKind, 24 * 3600_000)) {
    return new Response(JSON.stringify({ error: "send_already_reserved" }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const url = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;
  // Retries automatically on Meta rate limits (429) and 5xx, max 3 attempts.
  const waResp = await fetchWithRetry(
    url,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(waBody),
    },
    { label: "meta-wa-send", maxAttempts: 1 },
  );

  let waJson: any = {};
  try { waJson = JSON.parse(waResp.body); } catch { waJson = {}; }

  if (!waResp.ok) {
    const errMsg = (waResp.body || waResp.error || "").slice(0, 500);
    console.error(`WhatsApp send failed [${waResp.status}] after ${waResp.attempts} attempt(s): ${errMsg}`);
    await supabase.from("wa_messages").insert({
      conversation_id: conversationId,
      direction: "outbound",
      role: "system",
      content: body.text || `[template:${body.template_name}]`,
      template_name: body.template_name || null,
      error: `meta_${waResp.status} (${waResp.attempts} attempts): ${errMsg}`,
    });
    await logWaDecision(supabase, {
      conversationId, phone: conv.phone_normalized, route: "wa-andrei-send",
      decision: "failed", reasonCode: `meta_${waResp.status}`,
      autoKind: body.auto_kind || null, templateName: body.template_name || null,
      messageText: body.text || null, buttons: body.buttons || null,
      windowExpiresAt: conv.window_expires_at, awaitingReply: true,
      details: { attempts: waResp.attempts },
    });
    return new Response(
      JSON.stringify({ error: "meta_api_error", status: waResp.status, attempts: waResp.attempts, details: waJson }),
      { status: waResp.status || 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const waMsgId = waJson?.messages?.[0]?.id || null;
  await markPhoneSent(supabase, conv.phone_normalized, reservationKind, { wa_message_id: waMsgId });


  const sentButtons = normalizeSentButtons(body.buttons);
  await supabase.from("wa_messages").insert({
    conversation_id: conversationId,
    wa_message_id: waMsgId,
    direction: "outbound",
    role: "assistant",
    content: body.text || `[template:${body.template_name}]`,
    template_name: body.template_name || null,
    // Butoanele TRIMISE se înregistrează ca atare (24 dec 2026): până acum se
    // înregistrau doar apăsările, deci pasul 2 nu putea fi dovedit la audit.
    message_type: sentButtons.length ? "interactive" : (useTemplate ? "template" : "text"),
    tool_call: isAutomated || sentButtons.length
      ? {
          ...(isAutomated ? { auto_reply: body.auto_kind || "ai_reply" } : {}),
          ...(sentButtons.length ? { buttons_sent: sentButtons } : {}),
        }
      : null,
  });
  await logWaDecision(supabase, {
    conversationId, phone: conv.phone_normalized,
    route: isManualHuman ? "wa-andrei-send:manual" : "wa-andrei-send",
    decision: "sent", reasonCode: null,
    autoKind: body.auto_kind || null, templateName: body.template_name || null,
    messageText: body.text || null, buttons: sentButtons,
    waMessageId: waMsgId, windowExpiresAt: conv.window_expires_at,
  });

  await supabase.from("wa_conversations")
    .update({ last_outbound_at: new Date().toISOString() })
    .eq("id", conversationId);

  return new Response(JSON.stringify({ ok: true, wa_message_id: waMsgId }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
