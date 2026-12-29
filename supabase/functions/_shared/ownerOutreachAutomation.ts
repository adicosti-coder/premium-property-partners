// Automatizarea mesajelor către proprietari (decizie Adrian, 17 dec 2026).
//
// Reguli aprobate: doar proprietari verificați (`privat`, scor > 60),
// anunțuri complete pentru mesaj (telefon mobil, preț, suprafață, camere; fără fotografii/zonă, decizie Adrian 17 dec 2026), agențiile excluse (prag 85, vezi
// `ownerOutreachEligibility.ts`), maximum 10 mesaje pe zi, o singură dată
// per proprietar (vreodată, nu doar 30 de zile), trimitere doar
// 09:00–19:00 ora României, oprire la primul răspuns (worker-ul anulează
// la orice interacțiune inbound anterioară), raport zilnic la 08:00.
//
// Ruta: WhatsApp direct prin Meta Cloud API, coada `wa_outbound_queue`,
// șabloanele de preluare vânzare/închiriere — fără Make.
// Comutator fail-closed, implicit oprit: cheia `owner_outreach_automation`
// din `app_settings` deschide automatizarea DOAR cu valoarea explicită
// `enabled` (sau `{"enabled":true}`); lipsa rândului, o valoare neclară
// sau o eroare de citire înseamnă „oprit". Nimic nu pleacă până la
// activarea explicită a lui Adrian; dry-run-ul rămâne mereu permis.
// Fișier pur (fără Deno/Supabase), folosit de funcții și de teste.

import { autoFirstMessageSkip, validOutreachMobile, type AutoOutreachCandidate } from "./ownerOutreachEligibility.ts";
import { takeoverTestCohort, takeoverTestRank } from "./ownerTakeoverTestPolicy.ts";

export const OWNER_OUTREACH_AUTO_SOURCE = "owner_outreach_auto";
export const OWNER_OUTREACH_AUTOMATION_SETTING = "owner_outreach_automation";
export const OWNER_OUTREACH_DAILY_CAP = 10;

/**
 * Sursele de PRIM contact către proprietari (decizie Adrian, 18 dec 2026).
 * Toate trec prin același contor comun: maximum 10/zi, 09:00–19:00,
 * o singură dată per proprietar (vreodată), proprietar verificat, prag
 * agenție 85 — indiferent de cale (automatizare, bulk manual, coada Meta,
 * force/flush/retry, cereri de acord în masă). Reamintirile și reluările
 * după un prim contact (followup, recontact, estimate_followup, reminder
 * de acord, andrei_followup după apel) nu sunt prim contact și nu intră
 * în contor, dar rămân în fereastra 09:00–19:00 prin politicile lor.
 */
export const FIRST_CONTACT_SOURCES = [
  "owner_outreach_auto", "scraper", "auto_import", "auto_score", "publish_consent_request",
] as const;

export function isFirstContactSource(source: unknown): boolean {
  return (FIRST_CONTACT_SOURCES as readonly string[]).includes(String(source ?? ""));
}

/**
 * Cheia de deduplicare a primului contact (Adrian, 23 dec 2026): numărul
 * canonic E.164, fără fereastră de expirare — regula aprobată e o dată per
 * proprietar, vreodată. Orice revendicare istorică în
 * `owner_first_contact_claims` sau orice rând trimis/în coadă către același
 * număr (inclusiv pe același anunț, ex. acordul de publicare din 16 dec
 * urmat de baleierea din 23 dec) blochează un nou prim contact înainte de
 * punerea în coadă și, din nou, în worker înainte de apelul către Meta.
 */
export const FIRST_CONTACT_DEDUP_KEY = "phone_e164_once_ever";

export function firstContactDedupDecision(input: {
  claims?: number | null;
  sentOrQueued?: number | null;
}): "already_contacted_owner" | null {
  return (input.claims ?? 0) > 0 || (input.sentOrQueued ?? 0) > 0
    ? "already_contacted_owner"
    : null;
}

export type FirstContactGateReason = "outside_window" | "daily_cap" | "already_contacted";

/**
 * Eroarea definitivă de livrare Meta 131026 „Message undeliverable”
 * (decizie Adrian, 21 dec 2026): numărul nu are WhatsApp / e nelivrabil,
 * deci mesajul de prim contact nu a ajuns niciodată la proprietar.
 * Spre deosebire de respingerea sincronă din worker, ea vine asincron,
 * prin callback-ul de status din webhook, după ce Meta a acceptat
 * mesajul — claim-ul contorului comun trebuie eliberat acolo, altfel
 * plafonul de 10/zi se consumă pe numere moarte (primele două trimiteri
 * din 21 dec 2026 au eșuat așa și contorul a rămas la 2/10). Numărul se
 * marchează fără WhatsApp (DNC), ca să nu mai intre în coadă. Orice alt
 * eșec de livrare păstrează claim-ul: rezultatul poate fi incert, iar
 * eliberarea ar risca un al doilea prim contact. Pragurile >60/85 și
 * plafonul de 10/zi rămân neschimbate.
 */
export const META_UNDELIVERABLE_ERROR_CODE = 131026;

export function isMetaUndeliverableStatus(
  state: unknown,
  errors: unknown,
): boolean {
  return String(state ?? "") === "failed" &&
    Array.isArray(errors) &&
    errors.some((e) =>
      Number((e as { code?: unknown } | null)?.code) === META_UNDELIVERABLE_ERROR_CODE
    );
}

/** Doar eșecul definitiv 131026 eliberează claim-ul contorului comun. */
export function shouldReleaseFirstContactClaimOnDeliveryStatus(
  state: unknown,
  errors: unknown,
): boolean {
  return isMetaUndeliverableStatus(state, errors);
}

/** Decizia contorului comun pentru un prim contact, sau null dacă poate pleca. */
export function firstContactGateDecision(input: {
  source: unknown;
  sentToday: number;
  alreadyContacted?: boolean;
  now?: Date;
}): FirstContactGateReason | null {
  if (!isFirstContactSource(input.source)) return null;
  if (input.alreadyContacted) return "already_contacted";
  if (!automationWindowOpen(input.now ?? new Date())) return "outside_window";
  if (dailyCapReached(input.sentToday, 0)) return "daily_cap";
  return null;
}
const TZ = "Europe/Bucharest";
const OPEN_MIN = 9 * 60;   // 09:00
const CLOSE_MIN = 19 * 60; // 19:00 (exclusiv: ultimul minut de trimitere 18:59)

function localParts(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute"), s: get("second") };
}

function offsetMinutes(d: Date): number {
  const p = localParts(d);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

function bucharestLocalToUtc(y: number, m: number, d: number, h: number, min: number): Date {
  const guess = Date.UTC(y, m - 1, d, h, min);
  let t = guess - offsetMinutes(new Date(guess)) * 60000;
  t = guess - offsetMinutes(new Date(t)) * 60000;
  return new Date(t);
}

/** true doar în intervalul aprobat 09:00–19:00, ora României. */
export function automationWindowOpen(now: Date = new Date()): boolean {
  const p = localParts(now);
  const minutes = p.h * 60 + p.min;
  return minutes >= OPEN_MIN && minutes < CLOSE_MIN;
}

/** Următorul 09:05 ora României (azi dacă e înainte de 09:00, altfel mâine). */
export function nextAutomationSendAt(now: Date = new Date()): Date {
  const p = localParts(now);
  const minutes = p.h * 60 + p.min;
  const base = new Date(Date.UTC(p.y, p.m - 1, p.d) + (minutes < OPEN_MIN ? 0 : 86400000));
  return bucharestLocalToUtc(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), 9, 5);
}

/** Începutul zilei curente din România, ca moment UTC (pentru capul zilnic și raport). */
export function bucharestDayStartUtc(now: Date = new Date()): Date {
  const p = localParts(now);
  return bucharestLocalToUtc(p.y, p.m, p.d, 0, 0);
}

/** Interpretează comutatorul; doar valoarea explicită de pornire deschide poarta. */
export function parseAutomationSwitch(value: unknown): boolean {
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "enabled") return true;
    try { return parseAutomationSwitch(JSON.parse(v)); } catch { return false; }
  }
  if (value && typeof value === "object") {
    return (value as Record<string, unknown>).enabled === true;
  }
  return false;
}

/** Citește comutatorul din baza de date; orice eroare închide poarta. */
export async function isOwnerOutreachAutomationEnabled(sb: any): Promise<boolean> {
  try {
    const { data, error } = await sb
      .from("app_settings")
      .select("value")
      .eq("key", OWNER_OUTREACH_AUTOMATION_SETTING)
      .maybeSingle();
    if (error) return false;
    return parseAutomationSwitch(data?.value);
  } catch {
    return false;
  }
}

export type CompleteListing = AutoOutreachCandidate & {
  price?: number | null;
  size?: number | null;
  rooms?: number | null;
  zone?: string | null;
  location?: string | null;
  images?: unknown;
};

/**
 * Anunț complet pentru mesaj automat: telefon mobil, preț, suprafață, camere.
 * Fotografiile și zona nu mai sunt cerute (decizie Adrian, 17 dec 2026):
 * nu sunt necesare pentru un prim mesaj, iar șablonul cade pe „Timișoara"
 * când zona lipsește (`ownerOutreachZone`).
 */
export function isCompleteListing(p: CompleteListing | null | undefined): boolean {
  if (!p) return false;
  if (!validOutreachMobile(p.phone_normalized || p.contact_phone)) return false;
  if (!(Number(p.price ?? 0) > 0)) return false;
  if (!(Number(p.size ?? 0) > 0)) return false;
  return Number(p.rooms ?? 0) > 0;
}

export type AutomationSkip = ReturnType<typeof autoFirstMessageSkip> | "incomplete";

/**
 * De ce nu pleacă mesajul automat către acest anunț, sau null dacă poate:
 * regulile primului mesaj (proprietar verificat, prag 85, proaspăt, fără
 * excluderi, niciodată contactat) plus completitudinea anunțului.
 */
export function automationSkip(p: CompleteListing | null | undefined, now = new Date()): AutomationSkip {
  const skip = autoFirstMessageSkip(p, now, { takeoverTestCohort: true });
  if (skip) return skip;
  return isCompleteListing(p) ? null : "incomplete";
}

/** Capul zilnic: trimise azi + deja în coadă pentru azi ating limita aprobată. */
export function dailyCapReached(sentToday: number, queuedToday: number, cap = OWNER_OUTREACH_DAILY_CAP): boolean {
  return Math.max(0, sentToday) + Math.max(0, queuedToday) >= cap;
}

/**
 * Scopurile propunerilor „insight” care sunt lecții pentru Andrei, din auditul
 * conversațiilor reale. Restul propunerilor „insight” (piață/colectare, Make,
 * fără scop) nu sunt lecții și nu intră în numărătoarea din raportul zilnic.
 */
export const LESSON_PROPOSAL_SCOPES = ["whatsapp", "wa_objection", "site_chat", "owner_rate"] as const;

export function countPendingLessonProposals(
  rows: Array<{ proposed_value?: { scope?: unknown } | null }> | null | undefined,
): number {
  return (rows ?? []).filter((r) =>
    (LESSON_PROPOSAL_SCOPES as readonly string[]).includes(String(r?.proposed_value?.scope ?? ""))
  ).length;
}

export type DailyOutreachStats = {
  enabled: boolean;
  sentYesterday: number;
  repliesYesterday: number;
  /** Acorduri de preluare primite ieri (buton DA / DA scris). */
  consentsYesterday?: number;
  /** Refuzuri explicite ieri („Nu doresc” / „Nu”). */
  declinesYesterday?: number;
  /** Lecții propuse de audit, în așteptarea aprobării lui Adrian. */
  pendingLessons?: number;
  queuedNow: number;
  failedYesterday: number;
};

/** Secțiunea de raport zilnic (08:00) despre mesajele automate către proprietari. */
export function dailyOutreachReportText(s: DailyOutreachStats): string {
  const lines = [
    "",
    "Mesaje automate către proprietari (ieri):",
    `- Automatizare: ${s.enabled ? "PORNITĂ" : "oprită (comutatorul e închis, nimic nu pleacă)"}`,
    `- Trimise: ${s.sentYesterday} din maximum ${OWNER_OUTREACH_DAILY_CAP}/zi`,
    `- Răspunsuri primite: ${s.repliesYesterday}`,
    `- Acorduri de preluare: ${s.consentsYesterday ?? 0}`,
    `- Refuzuri: ${s.declinesYesterday ?? 0}`,
    `- Lecții propuse de audit, în așteptarea aprobării: ${s.pendingLessons ?? 0}`,
    `- Eșuate: ${s.failedYesterday}`,
    `- În coadă acum: ${s.queuedNow}`,
  ];
  return lines.join("\n");
}


/** Zi de trimitere aprobată: luni–sâmbătă, ora României (duminica nu pleacă prim contact). */
export function automationDayOpen(now: Date = new Date()): boolean {
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short" }).format(now);
  return weekday !== "Sun";
}

/**
 * Câți candidați evaluează o baleiere periodică a bazinului eligibil.
 * Anunțurile netrimisibile (incomplete, fără mobil valid, excluse) rămân cu
 * `outreach_status` null și revin la fiecare baleiere, ordonate cele mai
 * vechi primele: cu o limită mică, 30 de astfel de anunțuri ar bloca
 * definitiv evaluarea proprietarilor eligibili mai noi. Evaluarea e pură și
 * ieftină, iar trimiterea rămâne mărginită de capul comun de 10/zi, deci
 * baleierea acoperă tot bazinul plauzibil din fereastra de 30 de zile
 * (observat: bazin 7, intrare maximă 13/săptămână la 24 dec 2026).
 */
export const OWNER_OUTREACH_SWEEP_LIMIT = 200;

export type SweepCandidate = CompleteListing & { id: string; outreach_error?: string | null; category?: string | null; lead_score?: number | null };
export type SweepSkipped = { id: string; reason: AutomationSkip };

/**
 * Baleierea periodică a bazinului (23 dec 2026): proprietarii eligibili care
 * au ratat declanșatoarele punctuale (inserare, trecerea scorului, confirmarea
 * manuală, completarea ulterioară) sunt reevaluați la fiecare drenare a cozii.
 * Cei pregătiți pleacă prin `outreach-dispatch` (cap comun 10/zi, fereastră
 * 09:00–19:00 luni–sâmbătă, o dată per proprietar vreodată); pentru ceilalți
 * motivul respingerii se salvează per anunț, fără a schimba starea de contact,
 * ca anunțul să poată intra singur când motivul dispare (telefon recuperat,
 * câmp completat, scor crescut).
 */
export function sweepEvaluation(
  rows: SweepCandidate[] | null | undefined,
  now = new Date(),
): { ready: SweepCandidate[]; skipped: SweepSkipped[] } {
  const ready: SweepCandidate[] = [];
  const skipped: SweepSkipped[] = [];
  // Test 14 zile: închirierile primele, cohorta A/B din scor (jurnal).
  for (const row of takeoverTestRank(rows ?? [])) {
    const reason = automationSkip(row, now);
    if (reason) skipped.push({ id: row.id, reason });
    else ready.push(row);
  }
  return { ready, skipped };
}

/** Motivul salvat per anunț la baleiere; prefixul stabil evită rescrierea la fiecare rulare. */
export function sweepSkipNote(reason: string, now = new Date()): string {
  return `baleiere:${reason}@${now.toISOString()}`;
}

/** true dacă nota salvată spune deja același motiv (nu rescriem la fiecare baleiere). */
export function sweepSkipNoteCurrent(saved: string | null | undefined, reason: string): boolean {
  return String(saved ?? "").startsWith(`baleiere:${reason}@`);
}

/** Cohortă test pentru jurnal/raport: A >60, B 45–60. */
export function sweepCohort(row: SweepCandidate): "A" | "B" | null {
  return takeoverTestCohort(row.lead_score);
}
