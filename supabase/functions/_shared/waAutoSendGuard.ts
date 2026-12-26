// Poartă unică pentru mesajele WhatsApp AUTOMATE (anti-spam).
// Reguli:
//  1. DNC / refuz / conversație retrasă → nimic automat, cu o singură
//     excepție: închiderea de refuz cu textul exact aprobat
//     (`waExitGuard.APPROVED_REFUSAL_CLOSINGS`), o singură dată, chiar dacă
//     DNC a fost deja scris înainte de trimitere (24 dec 2026: eticheta
//     `owner_two_step_optout` nu era recunoscută, deci închiderea doi pași
//     probabil nu pleca niciodată). Eticheta singură, cu alt text, nu trece.
//  2. Fluxul în doi pași, înainte de pasul 2 → doar pasul 1, pasul 2 aprobat
//     cu butoane și închiderea de refuz (ownerTwoStepGuard.ts; Adrian,
//     24 dec 2026 — evaluarea/estimarea/vizionarea/LLM-ul nu mai pot pleca).
//  3. Mesaje proactive (fără inbound nou): maximum 1 la 24h per număr (toate variantele).
//  4. Mesaje reactive (răspuns la inbound): maximum 1 automat per mesaj primit.
//  5. Un singur „intro” per număr, odată ce unul a plecat cu succes.
import { phoneVariants } from "./waPhone.ts";
import { detectPublishIntent, isClearRefusal } from "./waAutoReply.ts";
import {
  twoStepOutboundDecision,
  type TwoStepFlowState,
} from "./ownerTwoStepGuard.ts";
import { WA_OWNER_TWO_STEP_TEMPLATE } from "./waOwnerOutreachTemplate.ts";
import {
  deriveOwnerState,
  extractOwnerZoneCorrection,
  ownerZoneConflict,
  type OwnerFlowState,
} from "./ownerStateMachine.ts";
import {
  APPROVED_REFUSAL_CLOSING_TEXTS,
  isApprovedRefusalClosing,
  isRefusalClosingKind,
} from "./waExitGuard.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

const BLOCKED_STATUSES = new Set(["closed", "opted_out", "rejected", "refused", "withdrawn", "retras", "dnc"]);
const INTRO_RE = /intro/i;
const DAY_MS = 24 * 3_600_000;

export type GuardResult = { allowed: true } | { allowed: false; reason: string };

/** Etichetă de închidere de refuz (textul exact se verifică separat). */
export function isRefusalAckKind(kind?: string | null): boolean {
  return isRefusalClosingKind(kind);
}

export function isIntroKind(kind?: string | null, template?: string | null): boolean {
  return INTRO_RE.test(`${kind || ""} ${template || ""}`);
}

/**
 * Starea în fluxul în doi pași, din TOATE dovezile disponibile — nu doar din
 * ultimul rând de consimțământ (cauza cazului Bran: rândul lipsea sau alt
 * rând, cu alt șablon, era „ultimul”, deci pasul 2 nu se declanșa și pleca
 * varianta cu estimare). Dovezi: orice rând `wa_publish_consents` cu
 * `request_template = outreach_disponibilitate_v1`, orice rând trimis din
 * coadă cu șablonul pasului 1, orice mesaj outbound cu șablonul pasului 1.
 * Pasul 2 trimis = mesaj outbound `owner_two_step2` pe orice conversație a
 * numărului.
 */
export async function loadTwoStepFlowState(
  sb: Sb,
  phone: string,
  convIds: readonly string[] = [],
): Promise<TwoStepFlowState & { ownerState: OwnerFlowState }> {
  const variants = phoneVariants(phone);
  if (!variants.length) return { inTwoStepFlow: false, step2Sent: false, ownerState: "necontactat" };
  const [consent, queue, step1Msg, step2Msg] = await Promise.all([
    sb.from("wa_publish_consents").select("id")
      .in("phone_normalized", variants)
      .eq("request_template", WA_OWNER_TWO_STEP_TEMPLATE)
      .limit(1),
    sb.from("wa_outbound_queue").select("id")
      .in("phone_normalized", variants)
      .eq("template_name", WA_OWNER_TWO_STEP_TEMPLATE)
      .eq("status", "sent")
      .limit(1),
    convIds.length
      ? sb.from("wa_messages").select("id")
        .in("conversation_id", convIds).eq("direction", "outbound")
        .eq("template_name", WA_OWNER_TWO_STEP_TEMPLATE).is("error", null)
        .limit(1)
      : Promise.resolve({ data: [] }),
    convIds.length
      ? sb.from("wa_messages").select("id")
        .in("conversation_id", convIds).eq("direction", "outbound")
        .contains("tool_call", { auto_reply: "owner_two_step2" })
        .is("error", null)
        .limit(1)
      : Promise.resolve({ data: [] }),
  ]);
  const inTwoStepFlow = !!(consent?.data?.length || queue?.data?.length || step1Msg?.data?.length);
  const step2Sent = !!step2Msg?.data?.length;
  // Starea unică per proprietar, derivată într-un singur loc
  // (ownerStateMachine.deriveOwnerState), nu reinterpretată per funcție.
  return {
    inTwoStepFlow, step2Sent,
    ownerState: deriveOwnerState({ step1Sent: inTwoStepFlow, step2Sent }),
  };
}

export async function checkAutoSend(
  sb: Sb,
  opts: {
    phone?: string | null;
    conversationId?: string | null;
    kind?: string | null;
    template?: string | null;
    text?: string | null;
    buttons?: readonly { id?: string; title?: string }[] | null;
    /** Mesaj-pereche imediat după unul deja verificat (pașii următori după
     * ofertă): sare doar ritmul 1/24h, nu DNC/refuzul/garda doi pași. */
    pairedFollowup?: boolean;
  },
): Promise<GuardResult> {
  let phone = opts.phone || null;
  if (!phone && opts.conversationId) {
    const { data } = await sb.from("wa_conversations").select("phone_normalized").eq("id", opts.conversationId).maybeSingle();
    phone = data?.phone_normalized || null;
  }
  if (!phone) return { allowed: false, reason: "no_phone" };
  const variants = phoneVariants(phone);
  if (!variants.length) return { allowed: false, reason: "no_phone" };

  const { data: convs } = await sb.from("wa_conversations")
    .select("id, status, last_inbound_at").in("phone_normalized", variants);
  const convIds: string[] = (convs ?? []).map((c: { id: string }) => c.id);

  // 0. Excepția de refuz: închiderea cu textul exact aprobat pleacă o
  // singură dată, chiar dacă DNC/conversația retrasă au fost deja scrise.
  // Dacă a plecat deja (aceeași etichetă sau același text, fără eroare),
  // nu se repetă. Eticheta cu alt text nu primește excepția.
  if (isApprovedRefusalClosing(opts.kind, opts.text)) {
    if (convIds.length) {
      const approvedTexts = [...(APPROVED_REFUSAL_CLOSING_TEXTS[opts.kind as string] ?? [])];
      const [byKind, byText] = await Promise.all([
        sb.from("wa_messages").select("id")
          .in("conversation_id", convIds).eq("direction", "outbound").is("error", null)
          .contains("tool_call", { auto_reply: opts.kind }).limit(1),
        sb.from("wa_messages").select("id")
          .in("conversation_id", convIds).eq("direction", "outbound").is("error", null)
          .in("content", approvedTexts).limit(1),
      ]);
      const already = !!(byKind?.data?.length || byText?.data?.length);
      if (already) return { allowed: false, reason: "refusal_closing_already_sent" };
    }
    return { allowed: true };
  }

  // 1. DNC
  const { data: dnc } = await sb.from("wa_dnc_list").select("id").in("phone_normalized", variants).limit(1);
  if (dnc?.length) return { allowed: false, reason: "dnc" };

  // 2. Conversații retrase / refuzate
  const blocked = (convs ?? []).find((c: { status?: string }) => c.status && BLOCKED_STATUSES.has(String(c.status)));
  if (blocked) return { allowed: false, reason: `conversation_${blocked.status}` };

  // 3. Ultimul mesaj al proprietarului este un refuz?
  const { data: lastIn } = await sb.from("wa_messages")
    .select("content, created_at").in("conversation_id", convIds).eq("direction", "inbound")
    .order("created_at", { ascending: false }).limit(1);
  const inbound = lastIn?.[0];
  if (inbound?.content) {
    const txt = String(inbound.content);
    if (isClearRefusal(txt) || detectPublishIntent(txt, { pendingConsent: true }) === "revoke") {
      return { allowed: false, reason: "owner_refused" };
    }
  }

  // 3a. Zona corectată de proprietar bate zona din anunț (Artmix Studio,
  // 24 dec 2026): un mesaj automat care repetă altă zonă cunoscută fără să
  // numească zona corectată e blocat. Corecția-continuare care numește zona
  // corectată trece. Sursa: rândul unic owner_flow_state, altfel ultimul
  // răspuns al proprietarului.
  {
    let correctedZone: string | null = null;
    try {
      const { data: flowRow } = await sb.from("owner_flow_state")
        .select("owner_corrected_zone").in("phone_normalized", variants).maybeSingle();
      correctedZone = flowRow?.owner_corrected_zone || null;
    } catch { /* tabelul apare la migrare; fără el rămâne răspunsul */ }
    if (!correctedZone && inbound?.content) {
      correctedZone = extractOwnerZoneCorrection(String(inbound.content));
    }
    const conflict = ownerZoneConflict(opts.text, correctedZone);
    if (conflict.conflict) {
      return { allowed: false, reason: `zone_correction_ignored:${conflict.mentionedZone}` };
    }
  }

  // 3b. Fluxul în doi pași: înainte de pasul 2, singurul mesaj automat de
  // continuare este pasul 2 aprobat cu butoane (plus pasul 1 și închiderea
  // de refuz). Evaluarea, estimarea, vizionarea, obiecțiile, salutul cu
  // estimare, cererea de acord, reminderul, follow-up-ul și textul LLM sunt
  // blocate aici, indiferent de ruta care le-a produs.
  const twoStep = twoStepOutboundDecision(
    await loadTwoStepFlowState(sb, phone, convIds),
    { kind: opts.kind, template: opts.template, text: opts.text, buttons: opts.buttons },
  );
  if (!twoStep.allowed) return twoStep;
  // Pasul 2 aprobat nu e blocat de limita de ritm: e răspunsul datorat
  // proprietarului care a confirmat, în fereastra de 24h.
  if (opts.kind === "owner_two_step2") return { allowed: true };
  // Fără conversație, ritmul/intro-ul nu se pot dovedi din mesaje, dar DNC,
  // refuzul și garda doi pași (din consimțăminte/coadă) au fost verificate.
  if (!convIds.length) return { allowed: true };
  if (opts.pairedFollowup) return { allowed: true };

  // Mesaje automate trimise cu succes (template sau marcate auto) în ultimele 24h.
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const { data: autoOut } = await sb.from("wa_messages")
    .select("created_at, template_name, tool_call")
    .in("conversation_id", convIds).eq("direction", "outbound").is("error", null)
    .gte("created_at", since)
    .or("template_name.not.is.null,tool_call.not.is.null")
    .order("created_at", { ascending: false }).limit(1);
  const lastAuto = autoOut?.[0];
  const inboundAt = inbound?.created_at ? Date.parse(inbound.created_at) : 0;

  if (lastAuto) {
    const lastAutoAt = Date.parse(lastAuto.created_at);
    // Reactiv: există inbound după ultimul automat → permis un singur răspuns.
    if (!(inboundAt > lastAutoAt)) return { allowed: false, reason: "rate_limit_24h" };
  }

  // 4. Intro deja trimis cu succes → niciun alt intro pe același profil.
  if (isIntroKind(opts.kind, opts.template)) {
    const { data: intro } = await sb.from("wa_messages")
      .select("id, template_name, tool_call")
      .in("conversation_id", convIds).eq("direction", "outbound").is("error", null)
      .not("template_name", "is", null).limit(50);
    if ((intro ?? []).some((m: { template_name?: string }) => isIntroKind(null, m.template_name))) {
      return { allowed: false, reason: "intro_already_sent" };
    }
  }
  return { allowed: true };
}
