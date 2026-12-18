// „Top 5 — sună acum” redefinit (decizie Adrian, 18 dec 2026).
//
// Regula de contact: WhatsApp întâi, voce doar după răspuns interesat.
// Lista nu mai e sunare la rece: intră doar proprietari verificați
// (`privat`, scor > 60, suspiciune agenție sub 85, fără do_not_call,
// anunț activ, cu telefon) care au răspuns deja pe WhatsApp cu interes
// (acord de preluare, întrebare sau răspuns scris fără refuz). Refuzul
// cel mai recent scoate proprietarul din listă, chiar dacă înainte a
// arătat interes. Fișier pur (fără Deno/Supabase), folosit de panoul
// Admin și de teste.

import { parallelVoiceBlockReason, type ParallelVoiceProspect } from "./parallelSendPolicy.ts";
import { classifyOwnerReply, ownerPhoneTail, type OutreachButtonKind } from "./ownerOutreachRate.ts";
import { isClearRefusal } from "./waAutoReply.ts";

export type Top5Prospect = ParallelVoiceProspect & {
  id: string;
  phone_normalized?: string | null;
  contact_phone?: string | null;
  predictive_score?: number | null;
  retry_count?: number | null;
};

export interface Top5WaReply {
  phone_normalized?: string | null;
  content?: string | null;
  created_at?: string | null;
}

export type Top5ReplyKind = Exclude<OutreachButtonKind, "refuz">;

export interface Top5CallCandidate<P extends Top5Prospect = Top5Prospect> {
  prospect: P;
  replyKind: Top5ReplyKind;
  replyAt: string;
  replyLabel: string;
}

export const TOP5_REPLY_LABELS: Record<Top5ReplyKind, string> = {
  acord: "A răspuns pe WhatsApp: DA, publicați gratuit",
  intrebare: "A răspuns pe WhatsApp: Am o întrebare",
  scris: "A răspuns pe WhatsApp",
};

/** Răspunsul arată interes (acord/întrebare/scris fără refuz), altfel null. */
export function interestedReplyKind(content: unknown): Top5ReplyKind | null {
  const text = String(content ?? "").trim();
  if (!text) return null;
  const kind = classifyOwnerReply(text);
  if (kind === "refuz" || isClearRefusal(text)) return null;
  return kind;
}

/**
 * Ultimul răspuns pe proprietar (cheie: ultimele 9 cifre, ca în contorul
 * comun). Doar ultimul contează: un refuz recent anulează interesul vechi.
 */
export function latestReplyByOwner(
  replies: Top5WaReply[] | null | undefined,
): Map<string, { kind: Top5ReplyKind | null; at: number }> {
  const latest = new Map<string, { kind: Top5ReplyKind | null; at: number }>();
  for (const reply of replies ?? []) {
    const tail = ownerPhoneTail(reply?.phone_normalized);
    const at = Date.parse(String(reply?.created_at ?? ""));
    if (tail.length !== 9 || !Number.isFinite(at)) continue;
    const prev = latest.get(tail);
    if (!prev || at > prev.at) {
      latest.set(tail, { kind: interestedReplyKind(reply?.content), at });
    }
  }
  return latest;
}

/**
 * Top 5 de sunat acum: eligibili pe regulile aprobate ȘI cu răspuns
 * interesat pe WhatsApp. Ordonare: acord întâi, apoi întrebare, apoi
 * răspuns scris; în același tip, răspunsul cel mai recent primul, apoi
 * predictive/lead score. Un singur anunț per proprietar.
 */
export function selectTop5CallNow<P extends Top5Prospect>(
  prospects: P[] | null | undefined,
  replies: Top5WaReply[] | null | undefined,
  options: { skipPreviouslyCalled?: boolean; limit?: number } = {},
): Top5CallCandidate<P>[] {
  const latest = latestReplyByOwner(replies);
  const rank: Record<Top5ReplyKind, number> = { acord: 0, intrebare: 1, scris: 2 };
  const seenOwners = new Set<string>();
  const candidates: Top5CallCandidate<P>[] = [];

  for (const prospect of prospects ?? []) {
    if (!prospect?.id) continue;
    if (parallelVoiceBlockReason(prospect)) continue;
    if (options.skipPreviouslyCalled && Number(prospect.retry_count ?? 0) >= 3) continue;
    const tail = ownerPhoneTail(prospect.phone_normalized ?? prospect.contact_phone);
    if (tail.length !== 9 || seenOwners.has(tail)) continue;
    const reply = latest.get(tail);
    if (!reply?.kind) continue;
    seenOwners.add(tail);
    candidates.push({
      prospect,
      replyKind: reply.kind,
      replyAt: new Date(reply.at).toISOString(),
      replyLabel: TOP5_REPLY_LABELS[reply.kind],
    });
  }

  candidates.sort((a, b) =>
    rank[a.replyKind] - rank[b.replyKind] ||
    Date.parse(b.replyAt) - Date.parse(a.replyAt) ||
    Number(b.prospect.predictive_score ?? 0) - Number(a.prospect.predictive_score ?? 0) ||
    Number(b.prospect.lead_score ?? 0) - Number(a.prospect.lead_score ?? 0),
  );
  return candidates.slice(0, options.limit ?? 5);
}
