/**
 * Confirmarea lui Adrian înainte de plata cu cardul (20 Dec 2026).
 *
 * Cererea de rezervare ajunge întâi la Adrian. Plata cu cardul se deschide
 * doar după confirmarea lui, iar suma încasată este tariful confirmat de
 * el (`confirmed_total`), niciodată totalul estimat automat — așa se evită
 * suprapunerile cu alte rezervări și plata la un tarif prea mic.
 * Linkul de plată expiră după 24 de ore de la confirmare (Adrian,
 * 20 Dec 2026): după expirare nopțile se eliberează și plata nu se mai
 * deschide până la o reconfirmare cu link nou. Fără migrație/cron —
 * expirarea se calculează din `owner_confirmed_at`.
 * Politică pură, oglindită în `supabase/functions/_shared/bookingPaymentConfirmation.ts`.
 */

export interface BookingConfirmationRow {
  status: string | null;
  owner_confirmed_at?: string | null;
  confirmed_total?: number | string | null;
  paid_at?: string | null;
}

/** Valabilitatea linkului de plată de la confirmarea lui Adrian. */
export const PAYMENT_LINK_TTL_HOURS = 24;

/** Momentul expirării linkului (confirmare + 24h); null neconfirmat/invalid. */
export function paymentLinkExpiresAt(row: BookingConfirmationRow): Date | null {
  if (!row.owner_confirmed_at) return null;
  const confirmedAt = new Date(row.owner_confirmed_at).getTime();
  if (!isFinite(confirmedAt)) return null;
  return new Date(confirmedAt + PAYMENT_LINK_TTL_HOURS * 60 * 60 * 1000);
}

/**
 * Link expirat: confirmat, neplătit live și trecut de 24h. O rezervare
 * plătită live (paid_at + confirmed) nu expiră niciodată.
 */
export function isPaymentLinkExpired(
  row: BookingConfirmationRow,
  now: Date = new Date(),
): boolean {
  if (row.paid_at && row.status === "confirmed") return false;
  const expiresAt = paymentLinkExpiresAt(row);
  return expiresAt != null && now.getTime() >= expiresAt.getTime();
}

/**
 * Cererea ține nopțile pentru plată doar cât linkul e valabil (sau e deja
 * plătită live). După expirare nopțile se eliberează pentru altă cerere.
 */
export function holdsNightsForPayment(
  row: BookingConfirmationRow,
  now: Date = new Date(),
): boolean {
  if (!row.owner_confirmed_at) return false;
  if (row.status === "cancelled" || row.status === "declined") return false;
  if (row.paid_at && row.status === "confirmed") return true;
  return !isPaymentLinkExpired(row, now);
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
export function canOpenCardPayment(
  row: BookingConfirmationRow,
  now: Date = new Date(),
): boolean {
  if (!row.owner_confirmed_at) return false;
  if (isPaymentLinkExpired(row, now)) return false;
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
