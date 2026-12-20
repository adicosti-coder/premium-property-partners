/**
 * Confirmarea lui Adrian înainte de plata cu cardul (20 Dec 2026).
 *
 * Cererea de rezervare ajunge întâi la Adrian. Plata cu cardul se deschide
 * doar după confirmarea lui, iar suma încasată este tariful confirmat de
 * el (`confirmed_total`), niciodată totalul estimat automat — așa se evită
 * suprapunerile cu alte rezervări și plata la un tarif prea mic.
 * Politică pură, oglindită în `supabase/functions/_shared/bookingPaymentConfirmation.ts`.
 */

export interface BookingConfirmationRow {
  status: string | null;
  owner_confirmed_at: string | null;
  confirmed_total: number | string | null;
  paid_at: string | null;
}

export const MIN_CONFIRMED_TOTAL_EUR = 2;
export const MAX_CONFIRMED_TOTAL_EUR = 100_000;

/** Tariful confirmat, rotunjit la cenți; null dacă lipsește sau e invalid. */
export function confirmedTotalEur(row: BookingConfirmationRow): number | null {
  const value = Number(row.confirmed_total);
  if (!isFinite(value) || value < MIN_CONFIRMED_TOTAL_EUR || value > MAX_CONFIRMED_TOTAL_EUR) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

/** Suma de încasat cu cardul, în cenți; null fără tarif confirmat valid. */
export function confirmedAmountCents(row: BookingConfirmationRow): number | null {
  const total = confirmedTotalEur(row);
  return total == null ? null : Math.round(total * 100);
}

/**
 * Plata se poate deschide doar pe o cerere confirmată de Adrian, cu tarif
 * confirmat, neanulată/nerefuzată și neplătită deja live.
 */
export function canOpenCardPayment(row: BookingConfirmationRow): boolean {
  if (!row.owner_confirmed_at) return false;
  if (confirmedAmountCents(row) == null) return false;
  if (row.status === "cancelled" || row.status === "declined") return false;
  if (row.paid_at && row.status === "confirmed") return false;
  return ["pending", "contacted", "confirmed"].includes(row.status ?? "");
}

/** Validarea tarifului introdus de Adrian la confirmare. */
export function validateConfirmedTotal(value: unknown): number | null {
  const num = typeof value === "number" ? value : Number(value);
  if (!isFinite(num) || num < MIN_CONFIRMED_TOTAL_EUR || num > MAX_CONFIRMED_TOTAL_EUR) {
    return null;
  }
  return Math.round(num * 100) / 100;
}
