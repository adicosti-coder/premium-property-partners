// Mașină de stări unică per proprietar (Adrian, 24 dec 2026).
//
// Problema: starea proprietarului era dedusă din tabele diferite de fiecare
// funcție (consimțăminte, coadă, mesaje, lifecycle), de unde dubluri,
// follow-up-uri care încălcau „stop la primul răspuns” și zona greșită
// repetată după corectarea proprietarului (Artmix Studio, 24 dec 2026:
// proprietarul a spus „zona spitalului județean”, mesajul propus a repetat
// „Centru” din anunț).
//
// Regula: o singură stare per proprietar, tranziții deterministe validate
// aici, zona corectată de proprietar bate întotdeauna zona din anunț în
// orice mesaj viitor. LLM-ul nu alege starea și nu alege zona.
export type OwnerFlowState =
  | "necontactat" | "pas1_trimis" | "confirmat" | "pas2_trimis"
  | "acord" | "refuz" | "intrebare" | "publicat" | "inchis"
  | "preluare_manuala";

export type OwnerFlowEvent =
  | "pas1_trimis" | "confirmare_disponibilitate" | "pas2_trimis"
  | "acord_publicare" | "refuz" | "intrebare" | "publicat"
  | "inchis" | "preluare_manuala" | "reluare_automata";

export const OWNER_FLOW_STATES: readonly OwnerFlowState[] = [
  "necontactat", "pas1_trimis", "confirmat", "pas2_trimis", "acord",
  "refuz", "intrebare", "publicat", "inchis", "preluare_manuala",
];

/** Stări terminale: niciun mesaj automat, indiferent de rută. */
export const OWNER_FLOW_TERMINAL: ReadonlySet<OwnerFlowState> = new Set(["refuz", "inchis"]);

/**
 * Tranzițiile permise. Refuzul e posibil din orice stare activă și e
 * terminal. Acordul contează DOAR după pasul 2 (un „DA” după pasul 1 e
 * confirmare de disponibilitate, nu acord — regula doi pași). Publicarea
 * doar din acord. Preluarea manuală (Adrian) poate veni oricând din stările
 * active; reluarea automată revine la starea dinaintea preluării, salvată
 * de apelant — aici revine conservator la `pas2_trimis` doar dacă pasul 2
 * plecase, altfel la `pas1_trimis` (vezi `resumeStateAfterManual`).
 */
const TRANSITIONS: Record<OwnerFlowState, Partial<Record<OwnerFlowEvent, OwnerFlowState>>> = {
  necontactat: { pas1_trimis: "pas1_trimis", refuz: "refuz", inchis: "inchis", preluare_manuala: "preluare_manuala" },
  pas1_trimis: {
    confirmare_disponibilitate: "confirmat", intrebare: "intrebare",
    refuz: "refuz", inchis: "inchis", preluare_manuala: "preluare_manuala",
  },
  confirmat: {
    pas2_trimis: "pas2_trimis", intrebare: "intrebare",
    refuz: "refuz", inchis: "inchis", preluare_manuala: "preluare_manuala",
  },
  pas2_trimis: {
    acord_publicare: "acord", intrebare: "intrebare",
    refuz: "refuz", inchis: "inchis", preluare_manuala: "preluare_manuala",
  },
  intrebare: {
    pas2_trimis: "pas2_trimis", acord_publicare: "acord",
    confirmare_disponibilitate: "confirmat",
    refuz: "refuz", inchis: "inchis", preluare_manuala: "preluare_manuala",
  },
  acord: { publicat: "publicat", refuz: "refuz", inchis: "inchis", preluare_manuala: "preluare_manuala" },
  publicat: { refuz: "refuz", inchis: "inchis", preluare_manuala: "preluare_manuala" },
  preluare_manuala: {
    reluare_automata: "pas1_trimis", refuz: "refuz", inchis: "inchis",
    acord_publicare: "acord", publicat: "publicat",
  },
  refuz: {},
  inchis: {},
};

export type OwnerTransition =
  | { ok: true; state: OwnerFlowState }
  | { ok: false; state: OwnerFlowState; reason: string };

/** Tranziție validată; evenimentul invalid nu schimbă starea. */
export function transitionOwnerState(state: OwnerFlowState, event: OwnerFlowEvent): OwnerTransition {
  const next = TRANSITIONS[state]?.[event];
  if (!next) {
    return {
      ok: false, state,
      reason: `tranziție nepermisă: ${state} + ${event}`,
    };
  }
  return { ok: true, state: next };
}

/** Starea la reluarea automată după preluare manuală, din dovezi. */
export function resumeStateAfterManual(step2Sent: boolean): OwnerFlowState {
  return step2Sent ? "pas2_trimis" : "pas1_trimis";
}

export interface OwnerFlowEvidence {
  step1Sent?: boolean;
  step2Sent?: boolean;
  /** Ultima clasificare a răspunsului proprietarului. */
  lastReplyKind?: "confirm" | "consent" | "refusal" | "question" | null;
  consentStatus?: string | null;
  published?: boolean;
  doNotContact?: boolean;
  manualHandoff?: boolean;
}

/**
 * Derivarea UNICĂ a stării din dovezi — singurul loc care interpretează
 * tabelele. Prioritate: refuz/DNC > publicat > acord (doar după pasul 2) >
 * preluare manuală > întrebare > pas2 > confirmat > pas1 > necontactat.
 * Un acord salvat fără pasul 2 trimis NU devine stare `acord` (acordurile
 * vechi pe „Ok” ambiguu rămân de reconciliat manual, nu se promovează).
 */
export function deriveOwnerState(ev: OwnerFlowEvidence): OwnerFlowState {
  if (ev.doNotContact || ev.lastReplyKind === "refusal"
    || ev.consentStatus === "revoked" || ev.consentStatus === "refused") return "refuz";
  if (ev.published) return "publicat";
  const consent = ev.lastReplyKind === "consent"
    || ev.consentStatus === "granted" || ev.consentStatus === "published";
  if (consent && ev.step2Sent) return "acord";
  if (ev.manualHandoff) return "preluare_manuala";
  if (ev.step2Sent) return ev.lastReplyKind === "question" ? "intrebare" : "pas2_trimis";
  if (ev.step1Sent && ev.lastReplyKind === "confirm") return "confirmat";
  if (ev.step1Sent && ev.lastReplyKind === "question") return "intrebare";
  if (ev.step1Sent) return "pas1_trimis";
  return "necontactat";
}

/** Eticheta în română pentru Admin/raport. */
export const OWNER_STATE_LABELS: Record<OwnerFlowState, string> = {
  necontactat: "Necontactat", pas1_trimis: "Pasul 1 trimis",
  confirmat: "Disponibilitate confirmată", pas2_trimis: "Pasul 2 trimis",
  acord: "Acord de publicare", refuz: "Refuz (oprire definitivă)",
  intrebare: "Întrebare de la proprietar", publicat: "Publicat",
  inchis: "Închis", preluare_manuala: "Preluat manual",
};

// ── Zona corectată de proprietar ─────────────────────────────────────────────
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/\s+/g, " ").trim();

/** Zone cunoscute, pentru detectarea conflictului în mesajele de ieșire. */
export const OWNER_KNOWN_ZONES: readonly string[] = [
  "spitalului județean", "Complex Studențesc", "Circumvalațiunii",
  "Torontalului", "Aradului", "Șagului", "Lipovei", "Girocului", "Urseni",
  "Soarelui", "Dâmbovița", "Blașcovici", "Take Ionescu", "Ultracentral",
  "Medicinei", "Stadion", "Braytim", "Mehala", "Iosefin", "Steaua",
  "Cetate", "Centru",
];

/**
 * Corecția de zonă spusă de proprietar în răspuns, ex. „Apartamentul este
 * în zona spitalului județean.” sau „nu e în Centru, e în zona Iosefin”.
 * Întoarce zona corectată (forma din mesaj, curățată) sau null. Nu ghicește
 * din simple mențiuni fără „zona”: doar formulări explicite de localizare.
 */
export function extractOwnerZoneCorrection(raw: string): string | null {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const m = text.match(
    /(?:este|e|se afl[aă]|situat(?:[aă])?)\s+(?:[îi]n\s+)?zona\s+([^.,;!?]{2,40})/i,
  ) ?? text.match(/nu\s+(?:e|este)\s+[îi]n\s+[^.,;!?]{2,30},\s*(?:e|este)\s+(?:[îi]n\s+)?zona\s+([^.,;!?]{2,40})/i)
    ?? text.match(/(?:corectez|precizez)[:\s]+(?:este\s+)?(?:[îi]n\s+)?zona\s+([^.,;!?]{2,40})/i);
  if (!m) return null;
  const zone = m[1].trim()
    .replace(/\s+(?:da|mai este valabil|este valabil).*$/i, "")
    .replace(/[.\s]+$/, "").trim();
  if (!zone || /\d/.test(zone) || zone.split(" ").length > 4) return null;
  return zone;
}

/**
 * Zona efectivă pentru orice mesaj viitor: corectată de proprietar >
 * complex aprobat > zona anunțului. Sursa se întoarce odată cu zona, ca
 * jurnalul să poată dovedi de ce s-a folosit.
 */
export function resolveOwnerZone(input: {
  ownerCorrectedZone?: string | null;
  complex?: string | null;
  listingZone?: string | null;
}): { zone: string; source: "proprietar" | "complex" | "anunt" | "generic" } {
  const corrected = String(input.ownerCorrectedZone ?? "").trim();
  if (corrected) return { zone: corrected, source: "proprietar" };
  const complex = String(input.complex ?? "").trim();
  if (complex) return { zone: complex, source: "complex" };
  const listing = String(input.listingZone ?? "").trim();
  if (listing) return { zone: listing, source: "anunt" };
  return { zone: "Timișoara", source: "generic" };
}

/**
 * Conflict de zonă într-un mesaj de ieșire: proprietarul a corectat zona,
 * dar mesajul numește altă zonă cunoscută („din Centru”) fără să numească
 * zona corectată. Mesajul de corecție care numește ambele („zona
 * spitalului județean, nu în Centru”) trece — e continuarea aprobată.
 */
export function ownerZoneConflict(
  outboundText: string | null | undefined,
  ownerCorrectedZone: string | null | undefined,
): { conflict: true; mentionedZone: string } | { conflict: false } {
  const corrected = String(ownerCorrectedZone ?? "").trim();
  const text = String(outboundText ?? "");
  if (!corrected || !text) return { conflict: false };
  const nt = norm(text);
  if (nt.includes(norm(corrected))) return { conflict: false };
  for (const z of OWNER_KNOWN_ZONES) {
    if (norm(z) === norm(corrected)) continue;
    const nz = norm(z);
    if (nt.includes(`din ${nz}`) || nt.includes(`zona ${nz}`) || nt.includes(`in ${nz}`)) {
      return { conflict: true, mentionedZone: z };
    }
  }
  return { conflict: false };
}
