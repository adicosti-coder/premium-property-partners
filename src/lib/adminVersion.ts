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

/** Doar un commit hex scurt (7–40) e acceptat; altceva înseamnă „necunoscut". */
export function shortCommit(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim().toLowerCase();
  return /^[0-9a-f]{7,40}$/.test(trimmed) ? trimmed.slice(0, 7) : "";
}

/**
 * Textul marcajului din subsol, ex. „Versiune 9e4bf9e · build 2026-12-25 08:10 UTC".
 * Fără commit cunoscut: „Versiune build 2026-12-25 08:10 UTC".
 * În dev (__APP_RELEASE__ = „dev"): „Versiune dev", cu commit dacă există.
 */
export function formatAdminVersion(
  commit: string | null | undefined,
  release: string | null | undefined,
): string {
  const short = shortCommit(commit);
  const build = (release ?? "").trim();
  if (build === "dev" || build === "") {
    return short ? `Versiune ${short} · dev` : "Versiune dev";
  }
  return short
    ? `Versiune ${short} · build ${build} UTC`
    : `Versiune build ${build} UTC`;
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
): string {
  const short = shortCommit(commit);
  if (short) return `Versiune ${short}`;
  const build = (release ?? "").trim();
  if (build === "dev" || build === "") return "Versiune dev";
  return `Versiune build ${build} UTC`;
}

/** Marcajul bundle-ului curent, din constantele de build. */
export function currentAdminVersion(): string {
  const commit = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "";
  const release = typeof __APP_RELEASE__ === "string" ? __APP_RELEASE__ : "";
  return formatAdminVersion(commit, release);
}

/** Marcajul scurt al bundle-ului curent, pentru mobil. */
export function currentAdminVersionShort(): string {
  const commit = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "";
  const release = typeof __APP_RELEASE__ === "string" ? __APP_RELEASE__ : "";
  return formatAdminVersionShort(commit, release);
}
