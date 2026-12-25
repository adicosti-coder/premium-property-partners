// Reconfirmarea publicării (Adrian, 26 dec 2026): proprietarii care au dat
// acordul de publicare în octombrie, dar anunțul a rămas ascuns
// (`needs_review`) pentru că nu mai apare pe portal, primesc O SINGURĂ dată
// șablonul aprobat `reconfirmare_publicare_v1`, pe numărul din acord.
//
// Ruta e dedicată și fail-closed, pentru că rutele existente o anulau pe
// drept: sursă necunoscută în coadă, follow-up blocat pentru
// `de_verificat`/răspuns anterior, curățarea anunțurilor vechi de peste
// 30 de zile și reminderul de acord care înlocuia șablonul. Aici:
//  - sursa și șablonul sunt exacte, altceva se anulează;
//  - acordul trebuie să existe, nerevocat, cu consimțământ înregistrat,
//    iar numărul din coadă trebuie să fie numărul din acord;
//  - proprietatea trebuie să fie încă ascunsă (`needs_review`) și activă;
//  - agenție (clasificare, marcaj, lista de agenții), DNC, do-not-call și
//    conversație închisă/dezabonată blochează ca peste tot;
//  - răspunsul anterior NU blochează: el e chiar acordul reconfirmat;
//  - o singură trimitere per proprietar, vreodată (verificat în worker
//    pe coadă + mesaje, înainte de rezervare);
//  - fereastră luni–sâmbătă 09:00–19:00 Europe/Bucharest, inclusiv la
//    `force` — duminica nu pleacă nimic, rândul se amână;
//  - nu e prim contact: contorul comun 10/zi și dedup-ul de prim contact
//    nu se consumă, dar în fluxul în doi pași înainte de pasul 2 ruta e
//    blocată ca orice altă continuare (politica cozii).
//
// Fișier pur (fără Deno/Supabase), folosit de worker și de teste.

export const PUBLISH_RECONFIRMATION_SOURCE = "publish_reconfirmation";
export const PUBLISH_RECONFIRMATION_TEMPLATE = "reconfirmare_publicare_v1";

const TZ = "Europe/Bucharest";
const OPEN_MIN = 9 * 60; // 09:00
const CLOSE_MIN = 19 * 60; // 19:00 (exclusiv: ultimul minut 18:59)
const QUEUE_H = 9, QUEUE_M = 5; // rândurile amânate pleacă la 09:05

function localParts(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    weekday: "short",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    y: Number(get("year")), m: Number(get("month")), d: Number(get("day")),
    h: Number(get("hour")), min: Number(get("minute")), s: Number(get("second")),
    weekday: get("weekday"),
  };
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

/**
 * `open` = se poate trimite acum (luni–sâmbătă 09:00–19:00, ora României).
 * `nextSendAt` = următorul 09:05 într-o zi permisă (duminica se sare).
 */
export function reconfirmationWindow(now: Date = new Date()): { open: boolean; nextSendAt: Date } {
  const p = localParts(now);
  const minutes = p.h * 60 + p.min;
  const open = p.weekday !== "Sun" && minutes >= OPEN_MIN && minutes < CLOSE_MIN;
  // Candidat: azi dacă e înainte de deschidere într-o zi permisă, altfel
  // zilele următoare până la prima zi care nu e duminică.
  for (let add = 0; add < 8; add++) {
    if (add === 0 && (p.weekday === "Sun" || minutes >= OPEN_MIN)) continue;
    const base = new Date(Date.UTC(p.y, p.m - 1, p.d) + add * 86400000);
    const candidate = bucharestLocalToUtc(
      base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), QUEUE_H, QUEUE_M,
    );
    if (localParts(candidate).weekday === "Sun") continue;
    if (candidate.getTime() > now.getTime()) return { open, nextSendAt: candidate };
  }
  // Nereachabil în practică (8 zile acoperă mereu o zi permisă).
  return { open, nextSendAt: new Date(now.getTime() + 86400000) };
}

/**
 * Parametrii șablonului, exact 4: {{1}} luna acordului, {{2}}
 * închiriere/vânzare, {{3}} zona, {{4}} prețul. Orice altceva se anulează
 * înainte de Meta — un parametru lipsă sau greșit nu pleacă la proprietar.
 */
export function reconfirmationParamsValid(params: unknown): boolean {
  if (!Array.isArray(params) || params.length !== 4) return false;
  const values = params.map((v) => String(v ?? "").trim());
  if (values.some((v) => !v)) return false;
  if (!["închiriere", "vânzare", "inchiriere", "vanzare"].includes(values[1].toLowerCase())) {
    return false;
  }
  return /\d/.test(values[3]);
}

export interface ReconfirmationFacts {
  /** Starea acordului din `wa_publish_consents` (null = acord lipsă). */
  consentStatus: string | null;
  revokedAt: string | null;
  consentedAt: string | null;
  publishedAt: string | null;
  /** Numărul din coadă e numărul din acord (variantele aceluiași număr). */
  phoneMatchesAgreement: boolean;
  propertyNeedsReview: boolean | null;
  propertyActive: boolean | null;
  agencyBlocked: boolean;
  doNotCall: boolean;
  /** Reconfirmare deja trimisă/în curs pentru număr sau anunț. */
  alreadySent: boolean;
  paramsValid: boolean;
}

export type ReconfirmationDecision =
  | { action: "allow" }
  | { action: "cancel"; status: string; reasonRo: string };

/**
 * Decizia de trimitere din faptele verificate în worker, înainte de
 * rezervarea numărului și de apelul către Meta. Fail-closed: orice fapt
 * lipsă sau contradictoriu anulează rândul, cu motivul în română.
 */
export function reconfirmationDecision(facts: ReconfirmationFacts): ReconfirmationDecision {
  const cancel = (status: string, reasonRo: string): ReconfirmationDecision => ({
    action: "cancel", status, reasonRo,
  });
  if (!facts.consentStatus) {
    return cancel(
      "blocked_reconfirmation_no_agreement",
      "anulat: reconfirmarea nu are acord de publicare înregistrat",
    );
  }
  if (facts.revokedAt || facts.consentStatus === "revoked") {
    return cancel(
      "blocked_reconfirmation_revoked",
      "anulat: acordul de publicare a fost revocat",
    );
  }
  if (!facts.phoneMatchesAgreement) {
    return cancel(
      "blocked_reconfirmation_phone_mismatch",
      "anulat: numărul din coadă nu e numărul din acordul de publicare",
    );
  }
  if (!["published", "granted"].includes(facts.consentStatus) || !(facts.consentedAt || facts.publishedAt)) {
    return cancel(
      "blocked_reconfirmation_no_agreement",
      "anulat: acordul de publicare nu e confirmat (stare sau dată lipsă)",
    );
  }
  if (facts.propertyNeedsReview !== true || facts.propertyActive !== true) {
    return cancel(
      "blocked_reconfirmation_not_hidden",
      "anulat: anunțul nu mai e ascuns în așteptarea reconfirmării",
    );
  }
  if (facts.agencyBlocked) {
    return cancel(
      "blocked_agency",
      "anulat: numărul sau anunțul e marcat agenție",
    );
  }
  if (facts.doNotCall) {
    return cancel(
      "blocked_dnc",
      "anulat: proprietarul a cerut să nu fie contactat",
    );
  }
  if (facts.alreadySent) {
    return cancel(
      "blocked_reconfirmation_already_sent",
      "anulat: reconfirmarea a fost deja trimisă acestui proprietar (o singură dată)",
    );
  }
  if (!facts.paramsValid) {
    return cancel(
      "blocked_reconfirmation_params",
      "anulat: parametrii reconfirmării sunt incompleți sau greșiți",
    );
  }
  return { action: "allow" };
}
