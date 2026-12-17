// Audit determinist al conversațiilor reale de pe site (decizie Adrian,
// 17 dec 2026): aceleași reguli ca pe WhatsApp (refuz, comision, promisiuni,
// context pierdut), aplicate pe chatul de pe site — inclusiv răspunsurile
// manuale către proprietari/vizitatori (rol „agent”) — plus semnalele din
// notele vizitatorilor și erorile chatbotului. Semnale pentru inspecție,
// nu verdict AI: propunerile intră pending și devin lecții doar cu
// aprobarea lui Adrian, în selecția unificată pe toate canalele.
// Modul pur (fără importuri Deno/DB), testat din src/lib/siteChatAudit.test.ts.
import { auditWaConversation, WA_AUDIT_RULES, type AuditCode, type AuditMessage } from "./waConversationAudit.ts";

export const SITE_CHAT_AUDIT_RULES = {
  ...WA_AUDIT_RULES,
  low_rating: {
    title: "Note mici de la vizitatori",
    label: "Vizitatori nemulțumiți de răspunsuri",
    lesson: "Când vizitatorul nu e mulțumit, răspunde direct la întrebare, cu cifrele aprobate, și oferă trecerea la un coleg pe WhatsApp fără să insiști comercial.",
  },
  chatbot_error: {
    title: "Erori ale chatbotului",
    label: "Erori tehnice repetate pe chatul de pe site",
    lesson: "Dacă nu poți răspunde sigur, spune scurt că verifici și oferă contactul direct; nu inventa un răspuns și nu pretinde că un coleg a preluat deja discuția.",
  },
} as const;
export type SiteChatAuditCode = keyof typeof SITE_CHAT_AUDIT_RULES;

// Praguri deterministe: o singură notă mică sau o eroare izolată nu
// generează propunere; semnalul trebuie să se repete.
export const LOW_RATING_MIN = 2;
export const LOW_RATING_MAX = 2;
export const CHATBOT_ERROR_MIN = 3;
// Erorile tehnice deja reparate nu mai generează propunere: semnalul e
// activ doar dacă cea mai recentă eroare e din ultimele 24 de ore.
// Diagnostic 17 dec 2026: cele 8 erori din fereastra de 14 zile erau
// toate din 15–16 dec (402 sold preplătit + thought_signature), cauze
// reparate pe 16 dec, zero erori după — auditul ar fi propus o lecție
// pentru o problemă închisă.
export const CHATBOT_ERROR_RECENT_MS = 24 * 3600000;

export interface SiteChatMessage {
  id?: string;
  role?: string | null;
  content?: string | null;
  created_at?: string;
}

/** Mesajele site → forma auditului comun: vizitator = inbound, Andrei/coleg = outbound. */
export function toAuditMessages(messages: SiteChatMessage[]): AuditMessage[] {
  return (messages ?? [])
    .filter((m) => m.role === "user" || m.role === "assistant" || m.role === "agent")
    .map((m) => ({
      id: m.id,
      direction: m.role === "user" ? "inbound" : "outbound",
      role: m.role === "agent" ? "agent" : m.role,
      content: m.content ?? "",
      created_at: m.created_at,
    }));
}

export function auditSiteChatConversation(messages: SiteChatMessage[]) {
  return auditWaConversation(toAuditMessages(messages)) as { code: AuditCode; message_id: string | null; label: string }[];
}

/** Numărul de note mici (≤2) dintr-o listă de note ale vizitatorilor. */
export function countLowRatings(ratings: { rating?: unknown }[]): number {
  return (ratings ?? []).filter((r) => {
    const v = Number(r?.rating);
    return Number.isFinite(v) && v <= LOW_RATING_MAX;
  }).length;
}

export interface ChatbotErrorSignal {
  total: number;
  latest: string | null;
  active: boolean;
}

/**
 * Semnalul de erori tehnice: activ doar la ≥3 erori în fereastră ȘI cea
 * mai recentă în ultimele 24 de ore. Un grup vechi, deja reparat, rămâne
 * istoric, nu propunere de lecție.
 */
export function chatbotErrorSignal(
  errors: { occurred_at?: unknown }[],
  nowMs: number,
): ChatbotErrorSignal {
  const times = (errors ?? [])
    .map((e) => Date.parse(String(e?.occurred_at ?? "")))
    .filter((t) => Number.isFinite(t));
  const latestMs = times.length ? Math.max(...times) : null;
  return {
    total: times.length,
    latest: latestMs === null ? null : new Date(latestMs).toISOString(),
    active: times.length >= CHATBOT_ERROR_MIN &&
      latestMs !== null && nowMs - latestMs <= CHATBOT_ERROR_RECENT_MS,
  };
}

/** Codurile cu semnal suficient pentru o propunere pending. */
export function siteChatSignalCodes(counts: Partial<Record<SiteChatAuditCode, number>>): SiteChatAuditCode[] {
  return (Object.keys(SITE_CHAT_AUDIT_RULES) as SiteChatAuditCode[]).filter((code) => {
    const n = counts[code] ?? 0;
    if (code === "low_rating") return n >= LOW_RATING_MIN;
    if (code === "chatbot_error") return n >= CHATBOT_ERROR_MIN;
    return n > 0;
  });
}
