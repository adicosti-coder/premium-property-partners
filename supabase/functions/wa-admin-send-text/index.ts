// Trimitere manuală (admin/intern) a unui mesaj text într-o conversație WhatsApp existentă.
// Folosește wa-andrei-send cu manual:true (mesaj de agent, în fereastra de 24h).
// Excepție: corecția aprobată de Adrian (`auto_kind:
// "owner_correction_approved"`) pleacă prin poarta comună, cu butoanele
// exacte ale pasului 2 — garda verifică forma, linkul anunțului conversației
// și unicitatea, iar jurnalul înregistrează decizia. La fel mesajul cu text
// exact aprobat de Adrian (`auto_kind: "owner_message_approved"`, fără
// butoane): exceptat doar de la limita de ritm, același text o singură
// dată, jurnal. Textul exact e aprobat de Adrian în chat înainte de apel;
// ruta nu acceptă alt `auto_kind`.
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { OWNER_APPROVED_MESSAGE_KIND, OWNER_CORRECTION_KIND } from "../_shared/ownerTwoStepGuard.ts";
import { TWO_STEP_BUTTONS } from "../_shared/waOwnerOutreachTemplate.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-cron-secret",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const denied = await requireInternalOrAdmin(req, cors);
  if (denied) return denied;
  let b: { conversation_id?: string; text?: string; auto_kind?: string } = {};
  try { b = await req.json(); } catch { /* */ }
  const text = String(b.text ?? "").trim();
  if (!b.conversation_id || !/^[0-9a-f-]{36}$/i.test(b.conversation_id) || !text || text.length > 1500) {
    return new Response(JSON.stringify({ error: "conversation_id și text sunt obligatorii" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
  const isCorrection = b.auto_kind === OWNER_CORRECTION_KIND;
  const isApprovedMessage = b.auto_kind === OWNER_APPROVED_MESSAGE_KIND;
  if (b.auto_kind && !isCorrection && !isApprovedMessage) {
    return new Response(JSON.stringify({ error: "auto_kind neacceptat pe ruta aceasta" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/wa-andrei-send`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-secret": Deno.env.get("WA_ANDREI_INTERNAL_SECRET") || "" },
    body: JSON.stringify(isCorrection
      ? {
          conversation_id: b.conversation_id, text,
          auto_kind: OWNER_CORRECTION_KIND,
          buttons: TWO_STEP_BUTTONS.map((btn) => ({ id: btn.id, title: btn.title })),
        }
      : isApprovedMessage
        ? { conversation_id: b.conversation_id, text, auto_kind: OWNER_APPROVED_MESSAGE_KIND }
        : { conversation_id: b.conversation_id, text, manual: true }),
  });
  const out = await r.text();
  return new Response(out, { status: r.status, headers: { ...cors, "Content-Type": "application/json" } });
});
