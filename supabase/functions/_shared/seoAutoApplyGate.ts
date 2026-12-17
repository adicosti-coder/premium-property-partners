// Poarta server-side pentru aplicările automate SEO (decizie Adrian, 17 dec 2026).
//
// Regula: nimic nu se aplică automat pe pagini publice fără aprobarea lui
// Adrian. Aplicările automate sau în masă (Auto-Pilot, bulk_fix, canonical
// bulk, auto-revert la regresie, auto-linking, benchmark apply) trec doar
// dacă flagul `seo_auto_apply` din `seo_settings` este explicit pornit.
// Implicit oprit și fail-closed: lipsa rândului, o valoare neclară sau o
// eroare de citire înseamnă „oprit".
//
// Aplicarea manuală per item, aprobată explicit în Admin, rămâne posibilă
// fără flag, dar cere marcajul `manual_approval: true` în corpul cererii,
// trimis de panouri doar la click-ul de aplicare (după confirmările din UI).
// Aceeași listă de tipuri automate e oglindită în migrația SQL pentru RPC-ul
// `seo_premium_plus_apply_override`; ține-le sincronizate.

export const SEO_AUTO_APPLY_SETTING_KEY = "seo_auto_apply";

/** Tipuri de schimbare considerate automate în RPC-ul Premium Plus. */
export const SEO_AUTOMATED_CHANGE_TYPES = [
  "autopilot",
  "master_one_click",
  "priority_sequence",
  "retry_failed",
] as const;

/** Singurul tip manual per item acceptat fără flag în RPC. */
export const SEO_MANUAL_CHANGE_TYPE = "priority_single";

export function isAutomatedChangeType(changeType: unknown): boolean {
  // Fail-closed: orice tip necunoscut sau implicit e tratat ca automat.
  return changeType !== SEO_MANUAL_CHANGE_TYPE;
}

/** Interpretează valoarea jsonb a flagului; doar `{"enabled": true}` deschide poarta. */
export function parseSeoAutoApplySetting(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return (value as Record<string, unknown>).enabled === true;
}

/** Citește flagul din baza de date; orice eroare închide poarta. */
export async function isSeoAutoApplyEnabled(sb: any): Promise<boolean> {
  try {
    const { data, error } = await sb
      .from("seo_settings")
      .select("value")
      .eq("key", SEO_AUTO_APPLY_SETTING_KEY)
      .maybeSingle();
    if (error) return false;
    return parseSeoAutoApplySetting(data?.value);
  } catch {
    return false;
  }
}

/**
 * Decide dacă o aplicare poate merge mai departe.
 * - `manualApproval === true`: aprobare explicită per item din Admin.
 * - altfel: doar cu flagul pornit.
 */
export async function canApplySeoChange(
  sb: any,
  opts: { manualApproval?: unknown } = {},
): Promise<boolean> {
  if (opts.manualApproval === true) return true;
  return isSeoAutoApplyEnabled(sb);
}

export const SEO_AUTO_APPLY_DISABLED = {
  ok: false,
  applied: false,
  reason: "auto_apply_disabled",
  error:
    "Aplicările automate SEO sunt oprite server-side (seo_settings.seo_auto_apply). " +
    "Aplică manual per item din Admin sau pornește flagul explicit.",
} as const;
