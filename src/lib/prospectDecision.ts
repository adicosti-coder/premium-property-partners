import { supabase } from "@/lib/supabaseClient";

/**
 * Calea unică de decizie pe anunț (decizia Adrian, 18 decembrie 2026).
 *
 * Confirmarea proprietarului, marcarea ca agenție, renunțarea (expirat /
 * indisponibil) și corectarea telefonului trec DOAR prin RPC-urile auditate
 * din Triere — cu stare anterioară păstrată, undo exact, curățarea listei de
 * agenții și anularea trimiterilor programate. Nicio componentă Admin nu mai
 * scrie direct în `prospect_listings` pentru aceste decizii: scrierea directă
 * ocolea auditul, undo-ul și curățarea blocklist-ului și putea declanșa
 * mesajul automat în afara regulilor aprobate.
 */

export const PROSPECT_DECISION_RPCS = {
  confirmPrivate: "admin_confirm_prospect_private",
  undoConfirmPrivate: "admin_undo_confirm_prospect_private",
  markAgency: "admin_mark_prospect_agency",
  undoMarkAgency: "admin_undo_mark_prospect_agency",
  dismiss: "admin_dismiss_prospect",
  restore: "admin_restore_prospect",
  updatePhone: "admin_update_prospect_phone",
} as const;

/** Motivul trimis la RPC pentru renunțare, din eticheta butonului. */
export function dismissReasonFor(reason: "expired" | "manual" | "indisponibil"): string {
  return reason === "expired" ? "expirat" : reason;
}

/**
 * RPC-ul de confirmare refuză anunțurile marcate ca agenție fără confirmarea
 * separată (override). Doar această eroare deschide dialogul de override;
 * refuzul pentru cuvinte de agenție în titlu/nume rămâne definitiv.
 */
export function isAgencyOverrideError(message: string | null | undefined): boolean {
  return /marcat ca agenție — e nevoie de confirmarea separată/i.test(message ?? "");
}

/** Plafonul unei republicări forțate manuale din Import Anunț (nu buclă automată). */
export const MAX_MANUAL_FORCE_PUBLISH = 25;

export function capForcePublishIds(ids: string[]): { ids: string[]; truncated: number } {
  const unique = [...new Set(ids)];
  return {
    ids: unique.slice(0, MAX_MANUAL_FORCE_PUBLISH),
    truncated: Math.max(0, unique.length - MAX_MANUAL_FORCE_PUBLISH),
  };
}

export interface ProspectDecisionResult {
  [key: string]: unknown;
  listing?: Record<string, unknown> & { id: string };
  affected?: Array<Record<string, unknown> & { id: string }>;
}

async function callDecisionRpc(
  name: (typeof PROSPECT_DECISION_RPCS)[keyof typeof PROSPECT_DECISION_RPCS],
  args: Record<string, unknown>,
): Promise<ProspectDecisionResult> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  if (error) throw error;
  return (data ?? {}) as ProspectDecisionResult;
}

/** Confirmă proprietar privat. Fără trimitere automată din confirmare. */
export function confirmProspectPrivate(id: string, overrideAgency = false) {
  return callDecisionRpc(PROSPECT_DECISION_RPCS.confirmPrivate, {
    p_id: id,
    p_override_agency: overrideAgency,
  });
}

export function undoConfirmProspectPrivate(id: string) {
  return callDecisionRpc(PROSPECT_DECISION_RPCS.undoConfirmPrivate, { p_id: id });
}

export function markProspectAgency(id: string) {
  return callDecisionRpc(PROSPECT_DECISION_RPCS.markAgency, { p_id: id });
}

export function undoMarkProspectAgency(id: string) {
  return callDecisionRpc(PROSPECT_DECISION_RPCS.undoMarkAgency, { p_id: id });
}

export function dismissProspect(id: string, reason: "expired" | "manual" | "indisponibil" = "indisponibil") {
  return callDecisionRpc(PROSPECT_DECISION_RPCS.dismiss, {
    p_id: id,
    p_reason: dismissReasonFor(reason),
  });
}

export function restoreProspect(id: string) {
  return callDecisionRpc(PROSPECT_DECISION_RPCS.restore, { p_id: id });
}

export function updateProspectPhone(id: string, normalizedPhone: string) {
  return callDecisionRpc(PROSPECT_DECISION_RPCS.updatePhone, {
    p_id: id,
    p_phone: normalizedPhone,
  });
}
