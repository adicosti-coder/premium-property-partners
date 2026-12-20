// Politica unică pentru greutatea îmbogățirii unui anunț (poze + text AI).
//
// Diagnostic 20 dec 2026 după-amiaza: 2 anunțuri active au eșuat repetat
// cu WORKER_RESOURCE_LIMIT (HTTP 546), inclusiv după resetarea aprobată
// de Adrian și 3 încercări noi. Ambele au cel puțin 6 poze, deci lotul
// plin de procesare; dintre anunțurile active îmbogățite cu succes,
// 83 din 91 au cel mult 2 poze și doar 3 au 6 sau mai multe. Pozele
// celor două nu sunt mari ca fișier (63–352 KB) sau ca dimensiune
// (cel mult 2048×1536): greutatea era în procesare — fiecare poză era
// decodată, îmbunătățită pixel cu pixel, codată JPEG, apoi decodată
// din nou și codată WebP. Un anunț avea și descrierea de 4.510
// caractere trimisă întreagă în promptul AI.
//
// Regulile de mai jos țin o îmbogățire în bugetul workerului: o singură
// decodare și o singură codare per poză (în funcția de îmbogățire),
// plafon de pixeli verificat din antetul fișierului înainte de
// decodare, buget de timp pentru poze după care restul rămân cu URL-ul
// original (previzualizare parțială, nu anunț eșuat) și descrierea
// pentru AI tăiată la o lungime rezonabilă. Pragurile de contactare
// (>60) și de agenție (85) nu se schimbă.

/** Câte poze se procesează cel mult per anunț (neschimbat). */
export const ENRICHMENT_MAX_IMAGES = 6;
/** Plafonul de octeți per poză descărcată (neschimbat: 12 MB). */
export const ENRICHMENT_MAX_IMAGE_BYTES = 12 * 1024 * 1024;
/**
 * Plafonul de pixeli acceptat la decodare. Peste el, poza rămâne cu
 * URL-ul original: un JPEG de câțiva MB poate decoda la sute de MB în
 * memorie, iar previzualizarea nu are nevoie de mai mult de ~12 MP.
 */
export const ENRICHMENT_MAX_IMAGE_PIXELS = 12_000_000;
/**
 * Bugetul de timp pentru procesarea pozelor într-o îmbogățire. Workerul
 * de coadă taie apelul la 90 s; după buget nu se mai pornește o poză
 * nouă, restul rămân cu URL-ul original și anunțul se încheie „done”,
 * nu „failed” cu încercarea arsă.
 */
export const ENRICHMENT_IMAGE_BUDGET_MS = 60_000;
/** Lungimea maximă a descrierii trimise în promptul AI de rescriere. */
export const ENRICHMENT_AI_DESCRIPTION_MAX_CHARS = 3_000;

export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * Dimensiunile din antetul JPEG (SOF) sau PNG (IHDR), fără decodare.
 * Întoarce null pentru alte formate sau antet trunchiat; apelantul
 * decide atunci pe baza plafonului de octeți.
 */
export function imageDimensionsFromHeader(
  bytes: Uint8Array,
): ImageDimensions | null {
  // PNG: semnătură 8 octeți, apoi chunk-ul IHDR cu lățime/înălțime BE.
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const width = (bytes[16] << 24) | (bytes[17] << 16) |
      (bytes[18] << 8) | bytes[19];
    const height = (bytes[20] << 24) | (bytes[21] << 16) |
      (bytes[22] << 8) | bytes[23];
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // JPEG: segmente FF xx cu lungime BE; SOF0/SOF1/SOF2 poartă dimensiunile.
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return width > 0 && height > 0 ? { width, height } : null;
      }
      // Markeri fără lungime (SOI, RSTn, TEM).
      if (marker === 0xd8 || marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const length = (bytes[i + 2] << 8) | bytes[i + 3];
      if (length < 2) return null;
      i += 2 + length;
    }
  }
  return null;
}

/**
 * Merită poza decodată și procesată, sau rămâne cu URL-ul original?
 * Plafoanele sunt pe octeți și pe pixeli (din antet, când e lizibil).
 */
export function shouldProcessEnrichmentImage(
  byteLength: number,
  dimensions: ImageDimensions | null,
): boolean {
  if (!Number.isFinite(byteLength) || byteLength <= 0) return false;
  if (byteLength > ENRICHMENT_MAX_IMAGE_BYTES) return false;
  if (
    dimensions &&
    dimensions.width * dimensions.height > ENRICHMENT_MAX_IMAGE_PIXELS
  ) {
    return false;
  }
  return true;
}

/** Mai e loc în buget pentru încă o poză procesată? */
export function enrichmentImageBudgetExceeded(
  startedMs: number,
  nowMs: number,
): boolean {
  return nowMs - startedMs >= ENRICHMENT_IMAGE_BUDGET_MS;
}

/** Descrierea pentru promptul AI, tăiată la plafon fără a rupe cuvinte. */
export function truncateDescriptionForAi(text: string): string {
  if (text.length <= ENRICHMENT_AI_DESCRIPTION_MAX_CHARS) return text;
  const cut = text.slice(0, ENRICHMENT_AI_DESCRIPTION_MAX_CHARS);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd();
}
