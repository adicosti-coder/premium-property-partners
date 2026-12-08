/**
 * Direct booking price — ONE source for the whole public guest flow.
 *
 * Nightly rate source: `properties.base_price_per_night` (Lovable Cloud),
 * looked up by apartment slug. The page, the booking form and the server
 * (`submit-booking-request`) all read this column; the server recomputes the
 * total and never trusts the client value.
 *
 * Cleaning fee and stay tax are NOT yet confirmed by the owner: they stay
 * `null` until approved values are set here AND in the edge mirror
 * `supabase/functions/_shared/directBookingPricing.ts` (parity-tested).
 */
export const DIRECT_BOOKING_FEES: {
  /** Fixed cleaning fee per stay, EUR. null = not yet confirmed. */
  cleaningFeeEur: number | null;
  /** Stay tax as % of accommodation total. null = not yet confirmed. */
  stayTaxPercent: number | null;
} = {
  cleaningFeeEur: null,
  stayTaxPercent: null,
};

export interface DirectBookingQuote {
  nights: number;
  nightlyRate: number;
  accommodation: number;
  discount: number;
  cleaningFee: number | null;
  stayTax: number | null;
  total: number;
  /** true when every fee is confirmed, so `total` is the final price. */
  isFinal: boolean;
}

export type QuoteDiscount = { type: "percentage" | "fixed" | string; value: number } | null | undefined;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) return 0;
  const diff = Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`);
  return diff > 0 ? Math.round(diff / 86_400_000) : 0;
}

export function quoteDirectBooking(
  nightlyRate: number | null | undefined,
  nights: number,
  discount?: QuoteDiscount,
  fees = DIRECT_BOOKING_FEES,
): DirectBookingQuote | null {
  if (!nightlyRate || nightlyRate <= 0 || !Number.isFinite(nightlyRate) || nights <= 0) return null;
  const accommodation = round2(nightlyRate * nights);
  let disc = 0;
  if (discount && discount.value > 0) {
    disc = discount.type === "percentage"
      ? round2(accommodation * Math.min(discount.value, 100) / 100)
      : Math.min(accommodation, round2(discount.value));
  }
  const afterDiscount = round2(accommodation - disc);
  const cleaningFee = fees.cleaningFeeEur == null ? null : round2(fees.cleaningFeeEur);
  const stayTax = fees.stayTaxPercent == null ? null : round2(afterDiscount * fees.stayTaxPercent / 100);
  const total = round2(afterDiscount + (cleaningFee ?? 0) + (stayTax ?? 0));
  return { nights, nightlyRate, accommodation, discount: disc, cleaningFee, stayTax, total, isFinal: cleaningFee != null && stayTax != null };
}

/** Dates (YYYY-MM-DD) of the nights between check-in (incl.) and check-out (excl.). */
export function stayNights(checkIn: string, checkOut: string): string[] {
  const n = nightsBetween(checkIn, checkOut);
  const start = Date.parse(`${checkIn}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

export function rangeHitsUnavailable(checkIn: string, checkOut: string, unavailable: ReadonlySet<string>): boolean {
  return stayNights(checkIn, checkOut).some((d) => unavailable.has(d));
}
