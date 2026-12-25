// Definiția unică a dezactivării automate retestabile a unui cuvânt-cheie.
//
// Monitorul de sănătate reactivează după 10 zile cuvintele dezactivate
// automat pentru zero rezultate repetate, ca să le retesteze. Înainte,
// interogarea de retestare lua orice rând inactiv cu `auto_disabled_reason`
// completat — deci și o dezactivare manuală sau o curățare aprobată care
// își nota motivul în coloana aceea s-ar fi desfăcut singură după 10 zile,
// câte 10 cuvinte o dată (curățarea Storia, 25 decembrie 2026, a ocolit
// capcana lăsând motivul gol; rădăcina e aici).
//
// Regula: la retestare intră DOAR motivele automate de zero rezultate,
// scrise de cele două rute automate, prin constantele de mai jos.
// Orice alt motiv — manual, curățare, raport Admin, text liber, gol —
// rămâne dezactivat până îl reactivează un om.

/** Motivul scris de colector la parcarea automată (12+ zerouri consecutive). */
export const KEYWORD_AUTO_PARK_REASON = "auto_park_12_consecutive_zero";

/** Motivul scris de monitorul de sănătate la dezactivarea pentru zero rezultate. */
export function keywordAutoZeroReason(consecutiveZero: number): string {
  return `Auto: ${consecutiveZero} scanări fără rezultate`;
}

const KEYWORD_AUTO_ZERO_REASON_PATTERN = /^Auto: \d+ scanări fără rezultate$/;

/**
 * Adevărat doar pentru dezactivarea automată de zero rezultate.
 * Motivul manual/de curățare, cel din raportul Admin
 * (`fara_rezultate_raport`), textul liber și motivul gol nu se retestează.
 */
export function isKeywordRetestEligibleReason(
  reason: string | null | undefined,
): boolean {
  if (!reason) return false;
  return (
    reason === KEYWORD_AUTO_PARK_REASON ||
    KEYWORD_AUTO_ZERO_REASON_PATTERN.test(reason)
  );
}

/**
 * Filtrul PostgREST `or(...)` echivalent, ca interogarea de retestare să
 * nu aducă rânduri manuale/curățate deloc. Tiparul `like` poate prinde și
 * variante nenumerice („Auto: multe scanări…"), de aceea monitorul
 * verifică fiecare rând și cu `isKeywordRetestEligibleReason` înainte de
 * reactivare — filtrul îngustează, predicatul decide.
 */
export function keywordRetestReasonOrFilter(): string {
  return [
    `auto_disabled_reason.eq.${KEYWORD_AUTO_PARK_REASON}`,
    'auto_disabled_reason.like."Auto: % scanări fără rezultate"',
  ].join(",");
}
