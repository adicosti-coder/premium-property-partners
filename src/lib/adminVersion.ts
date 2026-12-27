// Marcajul de versiune vizibil în subsolul Admin (25.12.2026): checklistul
// zilnic a lipsit din trei capturi deși era live, pentru că telefonul rula
// bundle-ul vechi și nimic pe ecran nu spunea ce versiune rulează. Marcajul
// arată commitul scurt din care s-a construit bundle-ul, ca dovada să se
// citească dintr-o privire, fără diagnostic.
//
// Commitul vine din build (__APP_COMMIT__, setat în vite.config.ts din
// mediul de build sau din git). Când buildul nu expune niciun commit,
// marcajul arată doar minutul buildului (__APP_RELEASE__) — niciodată un
// commit inventat.
//
// Alături de commit, marcajul arată și stampul service worker-ului servit
// acum de domeniu (SW_VERSION din /pwa-sw.js, citit no-store prin bypass-ul
// build-check): commitul spune ce bundle rulează telefonul, stampul spune
// ce servește domeniul, deci diferența domeniu/telefon se vede dintr-o
// singură captură, fără diagnostic separat (26.12.2026: telefonul arăta
// tabelul vechi deși domeniul servea deja buildul nou). Stamp necunoscut
// sau necitit se arată ca „SW ?", niciodată inventat.

/** Doar un commit hex scurt (7–40) e acceptat; altceva înseamnă „necunoscut". */
export function shortCommit(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim().toLowerCase();
  return /^[0-9a-f]{7,40}$/.test(trimmed) ? trimmed.slice(0, 7) : "";
}

/**
 * Stampul SW din sursa servită a /pwa-sw.js, ex. „2026-12-26-1-012c3b8"
 * (baza manuală + commitul/minutul stampat la build de
 * plugins/vite-stamp-service-worker.ts). Doar forma așteptată e acceptată;
 * orice altceva înseamnă „necunoscut", nu un stamp ghicit din alt text.
 */
export function extractServiceWorkerStamp(source: string | null | undefined): string {
  const match = (source ?? "").match(/SW_VERSION\s*=\s*'([0-9A-Za-z][0-9A-Za-z.-]*)'/);
  return match ? match[1] : "";
}

/**
 * Segmentul „ · SW <stamp>" al marcajului. `undefined` = stampul nu a fost
 * cerut încă (segmentul lipsește, comportamentul vechi); `null` sau stamp
 * invalid = citirea a eșuat, arătat cinstit ca „SW ?".
 */
function serviceWorkerSegment(swStamp: string | null | undefined): string {
  if (swStamp === undefined) return "";
  const stamp = extractServiceWorkerStamp(`SW_VERSION = '${(swStamp ?? "").trim()}'`);
  return stamp ? ` · SW ${stamp}` : " · SW ?";
}

/**
 * Textul marcajului din subsol, ex. „Versiune 9e4bf9e · build 2026-12-25 08:10 UTC
 * · SW 2026-12-25-5-9e4bf9e".
 * Fără commit cunoscut: „Versiune build 2026-12-25 08:10 UTC".
 * În dev (__APP_RELEASE__ = „dev"): „Versiune dev", cu commit dacă există.
 */
export function formatAdminVersion(
  commit: string | null | undefined,
  release: string | null | undefined,
  swStamp?: string | null,
): string {
  const short = shortCommit(commit);
  const build = (release ?? "").trim();
  const sw = serviceWorkerSegment(swStamp);
  if (build === "dev" || build === "") {
    return (short ? `Versiune ${short} · dev` : "Versiune dev") + sw;
  }
  return (
    (short
      ? `Versiune ${short} · build ${build} UTC`
      : `Versiune build ${build} UTC`) + sw
  );
}

/**
 * Forma scurtă pentru mobil, ex. „Versiune 9e4bf9e": commitul e dovada care
 * contează în captură, iar textul întreg nu încape lângă contoare pe telefon
 * (25.12.2026: marcajul întreg, la capătul rândului derulabil, lipsea din
 * captura de pe telefon). Fără commit cunoscut rămâne minutul buildului.
 */
export function formatAdminVersionShort(
  commit: string | null | undefined,
  release: string | null | undefined,
  swStamp?: string | null,
): string {
  const short = shortCommit(commit);
  const sw = serviceWorkerSegment(swStamp);
  if (short) return `Versiune ${short}${sw}`;
  const build = (release ?? "").trim();
  if (build === "dev" || build === "") return `Versiune dev${sw}`;
  return `Versiune build ${build} UTC${sw}`;
}

/** Marcajul bundle-ului curent, din constantele de build, plus stampul SW servit. */
export function currentAdminVersion(swStamp?: string | null): string {
  const commit = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "";
  const release = typeof __APP_RELEASE__ === "string" ? __APP_RELEASE__ : "";
  return formatAdminVersion(commit, release, swStamp);
}

/** Marcajul scurt al bundle-ului curent, pentru mobil, plus stampul SW servit. */
export function currentAdminVersionShort(swStamp?: string | null): string {
  const commit = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "";
  const release = typeof __APP_RELEASE__ === "string" ? __APP_RELEASE__ : "";
  return formatAdminVersionShort(commit, release, swStamp);
}
