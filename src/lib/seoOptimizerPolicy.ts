/**
 * Politica paginii Admin SEO Optimizer (decizia Adrian, 17.12.2026):
 * nimic nu se aplică automat pe pagini publice fără aprobarea lui în sesiunea
 * curentă, iar cifrele vechi persistate nu se prezintă ca stare actuală.
 */

/** Ordinea secțiunilor: decizii, stare reală, rezultat, unelte, automatizări. */
export const SEO_OPTIMIZER_SECTION_ORDER = [
  "decizii",
  "stare",
  "rezultat-audit",
  "unelte",
  "automatizari",
] as const;

/**
 * Auto-Pilotul nu repornește singur la redeschiderea paginii: starea
 * `enabled` persistată în localStorage este ignorată la încărcare, restul
 * setărilor (prag, interval, cap) se păstrează.
 */
export function autopilotConfigOnLoad<T extends { enabled: boolean }>(
  stored: Partial<T> | null | undefined,
  defaults: T,
): T {
  return { ...defaults, ...(stored ?? {}), enabled: false };
}

/**
 * Auto-apply pentru linkuri interne: setarea persistată în DB nu pornește
 * singură; adminul o reactivează explicit în sesiunea curentă.
 */
export function autoLinkingAutoApplyOnLoad(_persisted: boolean | undefined): boolean {
  return false;
}

/** O validare de schemă mai veche de 14 zile nu dovedește starea actuală. */
export const SCHEMA_VALIDATION_STALE_DAYS = 14;

export function isSchemaValidationStale(
  validatedAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!validatedAt) return true;
  const t = new Date(validatedAt).getTime();
  if (Number.isNaN(t)) return true;
  return (now - t) / 86_400_000 > SCHEMA_VALIDATION_STALE_DAYS;
}

/**
 * „Invalide” numără doar verdictele proaspete; cele vechi sunt „de revalidat”,
 * nu probleme actuale dovedite.
 */
export function classifySchemaVerdict(
  state: string,
  validatedAt: string | null | undefined,
  now: number = Date.now(),
): "invalid" | "de-revalidat" | "altul" {
  if (state !== "invalid" && state !== "error") return "altul";
  return isSchemaValidationStale(validatedAt, now) ? "de-revalidat" : "invalid";
}
