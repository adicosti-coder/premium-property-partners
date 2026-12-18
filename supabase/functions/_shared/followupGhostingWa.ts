// Cozile Follow-up și Ghosting conectate la răspunsurile WhatsApp
// (decizie Adrian, 18 dec 2026).
//
// Regula de contact: WhatsApp întâi, voce doar dacă a existat dialog și
// răspuns interesat. Ambele cozi citesc ultimul răspuns WhatsApp al
// numărului: refuzul cel mai recent scoate proprietarul din cozi și
// blochează trimiterea, interesul mută la voce, tăcerea rămâne pe
// WhatsApp în regulile aprobate (09:00–19:00 ora României; follow-up-ul
// pe conversație existentă nu e prim contact și nu intră în contorul
// comun de 10/zi, dar respectă fereastra și oprirea la refuz).
// Fișier pur (fără Deno/Supabase), folosit de panoul Admin, de
// `voice-agent-ghosting-detect` și de teste.

import { classifyOwnerReply, ownerPhoneTail } from "./ownerOutreachRate.ts";
import { isClearRefusal } from "./waAutoReply.ts";
import { parallelVoiceBlockReason, type ParallelVoiceProspect } from "./parallelSendPolicy.ts";
import type { Top5ReplyKind, Top5WaReply } from "./top5CallNow.ts";

export type WaReplyState = "refuz" | "interes" | "tacere";

export interface LatestWaReply {
  state: WaReplyState;
  kind: Top5ReplyKind | null;
  at: number | null;
}

/** Ultimul răspuns WhatsApp per proprietar (cheie: ultimele 9 cifre). */
export function latestWaReplyByOwner(
  replies: Top5WaReply[] | null | undefined,
): Map<string, LatestWaReply> {
  const latest = new Map<string, LatestWaReply>();
  for (const reply of replies ?? []) {
    const tail = ownerPhoneTail(reply?.phone_normalized);
    const at = Date.parse(String(reply?.created_at ?? ""));
    const text = String(reply?.content ?? "").trim();
    if (tail.length !== 9 || !Number.isFinite(at) || !text) continue;
    const prev = latest.get(tail);
    if (prev?.at != null && at <= prev.at) continue;
    const kind = classifyOwnerReply(text);
    if (kind === "refuz" || isClearRefusal(text)) {
      latest.set(tail, { state: "refuz", kind: null, at });
    } else {
      latest.set(tail, { state: "interes", kind, at });
    }
  }
  return latest;
}

export function latestWaReplyFor(
  phone: unknown,
  replies: Top5WaReply[] | null | undefined,
): LatestWaReply {
  const tail = ownerPhoneTail(phone);
  if (tail.length !== 9) return { state: "tacere", kind: null, at: null };
  return latestWaReplyByOwner(replies).get(tail) ?? { state: "tacere", kind: null, at: null };
}

/** Fereastra aprobată 09:00–19:00, ora României, în fiecare zi. */
export function whatsappWindowOpen(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return minutes >= 9 * 60 && minutes < 19 * 60;
}

export type QueueAction = "blocked_refusal" | "voice" | "whatsapp" | "whatsapp_window_closed";

export interface QueueDecision {
  action: QueueAction;
  state: WaReplyState;
  label: string;
  replyAt: string | null;
}

const INTEREST_LABELS: Record<Top5ReplyKind, string> = {
  acord: "A răspuns pe WhatsApp: DA, publicați gratuit — mută la voce",
  intrebare: "A răspuns pe WhatsApp: Am o întrebare — mută la voce",
  scris: "A răspuns pe WhatsApp — mută la voce",
};

/**
 * Decizia pentru un rând din coada Follow-up sau Ghosting, după ultimul
 * răspuns WhatsApp al numărului:
 * - refuz: scos din cozi, trimiterea blocată;
 * - interes + dialog existent + eligibil voce (privat verificat, scor
 *   peste 60, suspiciune agenție sub 85, fără do_not_call, când anunțul
 *   e cunoscut): voce;
 * - altfel (tăcere, sau interes fără dialog/eligibilitate): WhatsApp,
 *   doar în fereastra 09:00–19:00.
 */
export function queueDecisionFor(
  phone: unknown,
  replies: Top5WaReply[] | null | undefined,
  options: {
    hasDialog?: boolean;
    prospect?: ParallelVoiceProspect | null;
    now?: Date;
  } = {},
): QueueDecision {
  const reply = latestWaReplyFor(phone, replies);
  const replyAt = reply.at != null ? new Date(reply.at).toISOString() : null;

  if (reply.state === "refuz") {
    return {
      action: "blocked_refusal",
      state: reply.state,
      label: "A refuzat pe WhatsApp — scos din coadă, trimiterea blocată",
      replyAt,
    };
  }

  if (reply.state === "interes" && reply.kind) {
    const voiceBlocked = options.prospect ? parallelVoiceBlockReason(options.prospect) : null;
    if (options.hasDialog && !voiceBlocked) {
      return { action: "voice", state: reply.state, label: INTEREST_LABELS[reply.kind], replyAt };
    }
  }

  if (!whatsappWindowOpen(options.now ?? new Date())) {
    return {
      action: "whatsapp_window_closed",
      state: reply.state,
      label: "WhatsApp doar între 09:00 și 19:00 — amână trimiterea",
      replyAt,
    };
  }

  return {
    action: "whatsapp",
    state: reply.state,
    label: reply.state === "interes"
      ? "A răspuns pe WhatsApp — continuă pe WhatsApp"
      : "Fără răspuns pe WhatsApp — rămâne pe WhatsApp, 09:00–19:00",
    replyAt,
  };
}
