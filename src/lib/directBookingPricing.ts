/**
 * Direct booking price — ONE source for the whole public guest flow.
 * Nightly rate: `properties.base_price_per_night` by slug. Cleaning fee: grid below.
 * The server (`submit-booking-request`) recomputes the final price.
 * Mirror of `supabase/functions/_shared/directBookingPricing.ts` (parity-tested). Cleaning fee is not part of the management commission base.
 */
export type QuoteDiscount = { type: "percentage" | "fixed" | string; value: number } | null | undefined;

/** DIRECT5 (Adrian, 19 Dec 2026): 5% off accommodation on direct bookings,
 * applied in the displayed total AND in the card payment amount. Canonical
 * here so page, form and server never disagree; the discount_codes row is
 * kept in sync by migration but is not the source of truth for DIRECT5. */
export const DIRECT_BOOKING_DISCOUNT_CODE = "DIRECT5";
export const DIRECT5_DISCOUNT = { type: "percentage", value: 5 } as const;

export function discountForDirectCode(code: string | null | undefined): QuoteDiscount {
  return (code ?? "").trim().toUpperCase() === DIRECT_BOOKING_DISCOUNT_CODE
    ? { ...DIRECT5_DISCOUNT }
    : null;
}

/** Card payment amount in cents for a final quote; null when not final. */
export function paymentAmountCents(quote: DirectBookingQuote | null | undefined): number | null {
  if (!quote || !quote.isFinal || quote.total <= 0) return null;
  return Math.round(quote.total * 100);
}

/** Unit data needed for the cleaning-fee grid (columns of `properties`). */
export interface CleaningUnit {
  rooms?: number | null;
  bedrooms?: number | null;
  property_subtype?: string | null;
  name?: string | null;
}

/**
 * Approved cleaning-fee grid (EUR per stay), paid by the guest:
 * studio / 2 rooms ≤2 guests 20, ≤4 guests 30; 3+ rooms 30;
 * houses ≤4 guests 30, >4 guests 40. No stay tax is added to direct bookings.
 * Returns null when the data needed for the grid is missing ("se confirmă la rezervare").
 */
export function cleaningFeeFor(unit: CleaningUnit | null | undefined, guests: number | null | undefined): number | null {
  if (!unit || !guests || guests < 1 || !Number.isFinite(guests)) return null;
  const subtype = (unit.property_subtype ?? "").toLowerCase();
  const title = (unit.name ?? "").toLowerCase();
  const isHouse = /(^|[^a-zăâîșț])(cas[aă]|vil[aă])($|[^a-zăâîșț])/.test(subtype) && !/apartament|garsonier|studio/.test(title);
  if (isHouse) return guests <= 4 ? 30 : 40;
  const rooms = Number(unit.rooms) > 0 ? Number(unit.rooms) : Number(unit.bedrooms) > 0 ? Number(unit.bedrooms) : 0;
  if (!rooms) return null;
  if (rooms >= 3) return 30;
  if (guests <= 2) return 20;
  if (guests <= 4) return 30;
  return null;
}

export interface DirectBookingQuote {
  nights: number;
  nightlyRate: number;
  accommodation: number;
  discount: number;
  cleaningFee: number | null;
  total: number;
  /** true when the cleaning fee is known, so `total` is the final price. */
  isFinal: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) return 0;
  const diff = Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`);
  return diff > 0 ? Math.round(diff / 86_400_000) : 0;
}

/** Final price = nightly rate × nights (− discount) + cleaning fee from the grid. */
export function quoteDirectBooking(
  nightlyRate: number | null | undefined,
  nights: number,
  discount?: QuoteDiscount,
  cleaningFee: number | null = null,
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
  const fee = cleaningFee == null ? null : round2(cleaningFee);
  const total = round2(afterDiscount + (fee ?? 0));
  return { nights, nightlyRate, accommodation, discount: disc, cleaningFee: fee, total, isFinal: fee != null };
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
