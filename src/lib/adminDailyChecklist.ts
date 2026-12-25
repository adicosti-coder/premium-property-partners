import { TODAY_ROUTES } from "./adminTodayRoutes";

/**
 * Checklistul zilnic din „Astăzi”: ordinea de lucru după termen și bani,
 * nu după meniul Admin. Întâi ce expiră, apoi rezervările și sosirile,
 * apoi lead-urile calde, abia după aceea colectarea și administrarea.
 * Bifarea e pe zi (Europe/Bucharest), se păstrează local pe dispozitiv
 * și se sincronizează între dispozitive prin tabela admin_daily_checklist.
 */
export interface DailyChecklistStep {
  id: string;
  when: string;
  label: string;
  hint: string;
  /** Ruta exactă care rezolvă pasul; lipsește când pasul e doar citire. */
  route?: string;
}

export const DAILY_CHECKLIST_STEPS: readonly DailyChecklistStep[] = [
  {
    id: "exceptii-dimineata",
    when: "07:33–08:20",
    label: "Excepțiile de dimineață",
    hint: "pregătirea zilei, raportul de la 08:00 și alerta de colectare; fără excepții, nu deschizi alte rapoarte",
  },
  {
    id: "contoare-termen",
    when: "Imediat după",
    label: "Contoarele cu termen din Astăzi",
    hint: "răspunsuri care expiră, cereri neconfirmate, lead-uri peste 24h, sosiri azi — în ordinea afișată",
    route: TODAY_ROUTES.replies,
  },
  {
    id: "inbox-proprietari",
    when: "Înainte de orice altceva",
    label: "Inbox, filtrul Proprietari",
    hint: "cine așteaptă răspuns, în ordinea expirării ferestrei de 24 de ore; pasul 2 aprobat doar unde e legitim",
    route: TODAY_ROUTES.whatsappInbox,
  },
  {
    id: "rezervari-sosiri",
    when: "Dimineața",
    label: "Rezervări și sosiri",
    hint: "confirmi cererile directe doar la tariful exact; linkuri de plată neplătite, sosiri și plecări azi",
    route: TODAY_ROUTES.bookingRequestsUnconfirmed,
  },
  {
    id: "leaduri",
    when: "În jur de 10:00",
    label: "Lead-uri noi și peste 24h",
    hint: "inclusiv calculator; mesajul se aprobă de tine, nimic nu pleacă automat",
    route: TODAY_ROUTES.staleLeads,
  },
  {
    id: "flux-proprietari",
    when: "O dată pe zi",
    label: "Flux proprietari, o singură trecere",
    hint: "Răspunsuri, apoi De verificat și Necesită telefon; maximum 10 prim-contacte/zi, luni–sâmbătă 09:00–19:00",
    route: TODAY_ROUTES.ownerFlow,
  },
  {
    id: "gmail-pranz",
    when: "13:20",
    label: "Rezumatul Gmail",
    hint: "rezervări Airbnb noi, anunțuri Timișoara, livrări; o singură trecere, nu verificări repetate",
  },
  {
    id: "acorduri-publicari",
    when: "După-amiaza",
    label: "Acorduri și publicări",
    hint: "proprietari care au spus DA după pasul 2, anunțuri de publicat sau reconfirmat, contracte în lucru",
    route: TODAY_ROUTES.ownerFlow,
  },
  {
    id: "ultima-verificare",
    when: "Spre 19:00",
    label: "Ultima verificare: Inbox + Astăzi",
    hint: "ferestre care expiră peste noapte, cereri neconfirmate, sosiri mâine dimineață",
    route: TODAY_ROUTES.whatsappInbox,
  },
] as const;

const STEP_IDS = new Set(DAILY_CHECKLIST_STEPS.map((s) => s.id));

/** Ziua calendaristică la Europe/Bucharest, ca YYYY-MM-DD. */
export function bucharestDateKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Cheia de stocare a bifării pentru o zi; altă zi, alt checklist nebifat. */
export function dailyChecklistStorageKey(dateKey: string): string {
  return `admin-daily-checklist:${dateKey}`;
}

/** Păstrează doar pașii cunoscuți, fără duplicate, în ordinea checklistului. */
export function sanitizeCheckedSteps(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const present = new Set(values.filter((v): v is string => typeof v === "string" && STEP_IDS.has(v)));
  return DAILY_CHECKLIST_STEPS.filter((s) => present.has(s.id)).map((s) => s.id);
}

/** Citește bifările salvate; orice valoare stricată sau necunoscută se ignoră. */
export function parseCheckedSteps(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    return sanitizeCheckedSteps(JSON.parse(raw));
  } catch {
    return [];
  }
}

/**
 * Unirea bifărilor locale cu cele sincronizate, la prima încărcare:
 * niciun pas bifat pe vreun dispozitiv nu se pierde la sincronizare.
 */
export function mergeCheckedSteps(local: readonly string[], remote: unknown): string[] {
  return sanitizeCheckedSteps([...local, ...sanitizeCheckedSteps(remote)]);
}

/** Bifează sau debifează un pas; id-urile necunoscute nu intră niciodată. */
export function toggleCheckedStep(checked: readonly string[], id: string): string[] {
  if (!STEP_IDS.has(id)) return [...checked];
  return checked.includes(id) ? checked.filter((c) => c !== id) : [...checked, id];
}

export function checklistProgress(checked: readonly string[]): { done: number; total: number } {
  return {
    done: DAILY_CHECKLIST_STEPS.filter((s) => checked.includes(s.id)).length,
    total: DAILY_CHECKLIST_STEPS.length,
  };
}

/** Primul pas nebifat, în ordinea după termen și bani; null când ziua e gata. */
export function nextChecklistStep(checked: readonly string[]): DailyChecklistStep | null {
  return DAILY_CHECKLIST_STEPS.find((s) => !checked.includes(s.id)) ?? null;
}
