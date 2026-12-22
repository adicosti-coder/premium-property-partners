// Politica unică pentru coada de îmbogățire (previzualizarea anunțului
// pentru pasul 2 / publicare: titlu, descriere, poze optimizate).
//
// Diagnostic 19 dec 2026 seara, după repararea recuperării telefoanelor:
// următorul blocaj din fluxul de proprietari e previzualizarea —
// 50 de anunțuri active „pending”, cel mai vechi din mai 2026, 4 „failed”
// și 1 blocat în „processing” de peste o oră, deși cronul rulează la
// 5 minute. Cauzele, toate în selecția lotului:
//  - „pending” se citea cele mai noi întâi, deci restanța veche
//    îmbătrânea la nesfârșit sub anunțurile proaspete;
//  - „failed” primea doar locurile rămase după „pending”, deci cu
//    restanță mare reluările nu ajungeau niciodată în lot;
//  - „processing” nu era reluat niciodată: un worker oprit la mijloc
//    condamna anunțul definitiv;
//  - agențiile cunoscute consumau îmbogățiri (AI + poze), deși nu
//    intră niciodată în catalog sau în fluxul de proprietari;
//  - apelul de îmbogățire nu avea timeout, deci un apel blocat ținea
//    tot lotul.
// Regulile de mai jos țin lotul pe anunțurile care contează pentru
// proprietar: eligibilele de contactat primele (previzualizarea lor
// pleacă în pasul 2), apoi clasificatele sub pragul de agenție,
// completele, restul; în interior, cele din fereastra de 30 de zile
// înaintea celor vechi, cele mai vechi întâi la egalitate.
// Pragul de agenție (85) și excluderea agențiilor nu se schimbă.
// Diagnostic 20 dec 2026 dimineața: debitul a căzut la ~0 (3 îmbogățiri
// de la deploy, pending 22 cu 0 încercări) deși cronul rula la 5 minute
// cu succes — workerul filtra prospect_type='proprietar', dar toate
// pending-urile active erau prospect_type='necunoscut' (17 de_verificat,
// 1 privat cu telefon), deci fiecare rulare alegea 0 candidați.
// prospect_type nu e criteriu de îmbogățire: contează activ + neagenție
// cunoscută (politica de mai jos), nu eticheta istorică a colectării.

import { isKnownAgency } from "./verificationQueuePolicy.ts";

export const ENRICHMENT_MAX_ATTEMPTS = 3;
/**
 * Cota AI gratuită epuizată (decizie Adrian, 22 dec 2026: coadă gratuită
 * de reîncercare, fără rută plătită): rescrierea nu se marchează „done”
 * fără text și nu arde plafonul normal de 3 încercări în câteva minute.
 * Rămâne „failed” cu eroarea de mai jos, reîncercată la 6 ore (cota
 * gratuită se resetează zilnic), până la 12 încercări (~3 zile), apoi
 * se oprește curat, anunțul păstrat cu textul original.
 */
export const AI_QUOTA_ERROR = "ai_quota_exhausted";
export const ENRICHMENT_QUOTA_MAX_ATTEMPTS = 12;
export const ENRICHMENT_QUOTA_RETRY_MINUTES = 360;

/** Eroarea e de cotă/facturare AI (429/402), nu un eșec al anunțului? */
export function isAiQuotaError(status: number, body: string): boolean {
  if (status === 429 || status === 402) return true;
  return /quota|rate.?limit|resource_exhausted|billing_not_configured/i.test(body);
}

/** Următoarea reîncercare după cotă epuizată, sau null la plafon. */
export function aiQuotaNextRetryAt(attempts: number, nowMs: number): string | null {
  if (attempts >= ENRICHMENT_QUOTA_MAX_ATTEMPTS) return null;
  return new Date(nowMs + ENRICHMENT_QUOTA_RETRY_MINUTES * 60_000).toISOString();
}
/**
 * Bugetul unei rulări: după atât nu se mai pornește un candidat nou.
 * Lotul e secvențial cu timeout de 90 s pe apel; fără buget, o rulare
 * oprită de platformă la mijloc lasă candidatul în „processing” cu
 * încercarea arsă și reluare abia după 30 de minute. Candidatul
 * nepornit rămâne „pending” neatins pentru rularea următoare (5 min).
 */
export const ENRICHMENT_RUN_BUDGET_MS = 100_000;

/** Mai e loc în rulare pentru încă un apel de îmbogățire? */
export function enrichmentRunHasBudget(
  startedMs: number,
  nowMs: number,
): boolean {
  return nowMs - startedMs < ENRICHMENT_RUN_BUDGET_MS;
}
/** „Processing” mai vechi de atât = worker oprit la mijloc, se reia. */
export const ENRICHMENT_STUCK_PROCESSING_MINUTES = 30;
/** Fereastra de prim contact; previzualizarea ei contează întâi. */
export const ENRICHMENT_FRESH_WINDOW_DAYS = 30;

export type EnrichmentCandidate = {
  id: string;
  seller_type?: string | null;
  agency_suspicion_score?: number | null;
  phone_normalized?: string | null;
  contact_phone?: string | null;
  lead_score?: number | null;
  price?: number | null;
  size?: number | null;
  rooms?: number | string | null;
  enrichment_status?: string | null;
  enrichment_attempts?: number | null;
  enrichment_next_retry_at?: string | null;
  enrichment_error?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type EnrichmentDecision = {
  eligible: boolean;
  retry: boolean;
  reason:
    | "pending"
    | "failed_due"
    | "stuck_processing"
    | "known_agency"
    | "attempts_exhausted"
    | "retry_not_due"
    | "processing"
    | "done";
};

/** De ce intră (sau nu) un anunț în lotul de îmbogățire. */
export function enrichmentDecision(
  row: EnrichmentCandidate,
  nowMs: number,
): EnrichmentDecision {
  if (isKnownAgency(row)) {
    return { eligible: false, retry: false, reason: "known_agency" };
  }
  const status = row.enrichment_status ?? "pending";
  const attempts = row.enrichment_attempts ?? 0;
  if (status === "done") {
    // Restanța de dinainte de coadă: „done” fără rescriere AI (cotă
    // epuizată) reintră o dată în coadă, cu același plafon de cotă;
    // după prima reîncercare eroarea devine AI_QUOTA_ERROR.
    if (
      row.enrichment_error === "ai_rewrite_skipped" &&
      attempts < ENRICHMENT_QUOTA_MAX_ATTEMPTS
    ) {
      const dueMs = Date.parse(row.enrichment_next_retry_at ?? "");
      if (Number.isFinite(dueMs) && dueMs > nowMs) {
        return { eligible: false, retry: true, reason: "retry_not_due" };
      }
      return { eligible: true, retry: true, reason: "failed_due" };
    }
    return { eligible: false, retry: false, reason: "done" };
  }
  if (status === "failed") {
    const maxAttempts = row.enrichment_error === AI_QUOTA_ERROR
      ? ENRICHMENT_QUOTA_MAX_ATTEMPTS
      : ENRICHMENT_MAX_ATTEMPTS;
    if (attempts >= maxAttempts) {
      return { eligible: false, retry: false, reason: "attempts_exhausted" };
    }
    const dueMs = Date.parse(row.enrichment_next_retry_at ?? "");
    if (Number.isFinite(dueMs) && dueMs > nowMs) {
      return { eligible: false, retry: true, reason: "retry_not_due" };
    }
    return { eligible: true, retry: true, reason: "failed_due" };
  }
  if (status === "processing") {
    const updatedMs = Date.parse(row.updated_at ?? "");
    const stuck =
      Number.isFinite(updatedMs) &&
      nowMs - updatedMs >= ENRICHMENT_STUCK_PROCESSING_MINUTES * 60_000;
    if (!stuck) return { eligible: false, retry: true, reason: "processing" };
    if (attempts >= ENRICHMENT_MAX_ATTEMPTS) {
      return { eligible: false, retry: true, reason: "attempts_exhausted" };
    }
    return { eligible: true, retry: true, reason: "stuck_processing" };
  }
  return { eligible: true, retry: false, reason: "pending" };
}

function enrichmentTier(row: EnrichmentCandidate): number {
  const complete =
    row.price != null && row.size != null && row.rooms != null && row.rooms !== "";
  const hasPhone = !!(row.phone_normalized || row.contact_phone);
  // Eligibil de contactat: previzualizarea lui pleacă în pasul 2.
  if (
    row.seller_type === "privat" &&
    hasPhone &&
    (row.lead_score ?? 0) > 60 &&
    complete
  ) {
    return 0;
  }
  // Clasificat sub pragul de agenție și complet: următorul val eligibil
  // după telefon/scor, previzualizarea să fie gata din timp.
  if (row.agency_suspicion_score != null && complete) return 1;
  if (complete) return 2;
  return 3;
}

/**
 * Lotul de îmbogățire: cel puțin o treime din lot e rezervată
 * reluărilor scadente (failed + processing blocat), ca restanța
 * „pending” să nu le înfometeze din nou; restul merge pe rang.
 * Agențiile cunoscute ies complet — excluderea nu se slăbește,
 * previzualizarea unei agenții nu se mai generează deloc.
 */
export function rankEnrichmentCandidates<T extends EnrichmentCandidate>(
  rows: T[],
  limit: number,
  nowMs: number,
): T[] {
  if (limit <= 0) return [];
  const fresh = (r: T): number => {
    const createdMs = Date.parse(r.created_at ?? "");
    return Number.isFinite(createdMs) &&
      nowMs - createdMs <= ENRICHMENT_FRESH_WINDOW_DAYS * 86_400_000
      ? 0
      : 1;
  };
  const ranked = rows
    .map((row) => ({ row, decision: enrichmentDecision(row, nowMs) }))
    .filter((x) => x.decision.eligible)
    .sort((a, b) => {
      const byTier = enrichmentTier(a.row) - enrichmentTier(b.row);
      if (byTier) return byTier;
      const byFresh = fresh(a.row) - fresh(b.row);
      if (byFresh) return byFresh;
      const byLead = (b.row.lead_score ?? -1) - (a.row.lead_score ?? -1);
      if (byLead) return byLead;
      return String(a.row.created_at ?? "").localeCompare(
        String(b.row.created_at ?? ""),
      );
    });
  const retryReserve = Math.min(
    ranked.filter((x) => x.decision.retry).length,
    Math.ceil(limit / 3),
  );
  const selected: typeof ranked = [];
  const selectedIds = new Set<string>();
  for (const x of ranked) {
    if (selected.length >= retryReserve) break;
    if (!x.decision.retry) continue;
    selected.push(x);
    selectedIds.add(x.row.id);
  }
  for (const x of ranked) {
    if (selected.length >= limit) break;
    if (selectedIds.has(x.row.id)) continue;
    selected.push(x);
    selectedIds.add(x.row.id);
  }
  const rankIndex = new Map(ranked.map((x, i) => [x.row.id, i]));
  return selected
    .sort((a, b) => (rankIndex.get(a.row.id) ?? 0) - (rankIndex.get(b.row.id) ?? 0))
    .map((x) => x.row);
}
