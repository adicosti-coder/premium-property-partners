/**
 * Edge mirror of src/lib/directBookingList.ts (Adrian, 20 Dec 2026):
 * NordOne and GREEN FOREST (Denya Forest) left the portfolio, so a direct
 * booking request for them is refused server-side even if a stale page or a
 * hand-crafted request still sends their slug. Parity-tested against the
 * frontend policy.
 */
export const DIRECT_BOOKING_EXITED_SLUGS = [
  "nordone-apart-hotel-premium",
  "green-forest-apart-hotel",
] as const;

export const DIRECT_BOOKING_NEWEST_SLUGS = [
  "prime-city-of-mara-deluxe-apartment",
  "central-modern-sky-terrace-apart-hotel",
] as const;

export const isDirectBookableSlug = (slug: string): boolean =>
  !(DIRECT_BOOKING_EXITED_SLUGS as readonly string[]).includes(slug);
