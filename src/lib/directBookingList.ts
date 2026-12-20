/**
 * Direct-booking list policy (Adrian, 20 Dec 2026).
 *
 * NordOne and GREEN FOREST (Denya Forest) left the portfolio, yet the
 * direct-booking dropdown still opened on NordOne (first catalogue entry,
 * hence the default selection) with GREEN FOREST second, while the newest
 * apartments sat at the very end of the scrollable list and looked missing.
 * The bookable list therefore excludes the exited units and puts the newest
 * apartments first. Adrian then decided (20 Dec 2026) to remove the exited
 * units from the catalogue and every surface and restate the figure as
 * 17 active stays; this slug guard stays as defence in depth for stale
 * pages and hand-built requests.
 * Edge mirror: supabase/functions/_shared/directBookingList.ts (parity-tested).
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

export const getDirectBookingProperties = <T extends { slug: string; isActive?: boolean }>(
  catalogue: readonly T[],
): T[] => {
  const bookable = catalogue.filter(
    (property) => property.isActive !== false && isDirectBookableSlug(property.slug),
  );
  const newest = DIRECT_BOOKING_NEWEST_SLUGS.flatMap((slug) =>
    bookable.filter((property) => property.slug === slug),
  );
  const rest = bookable.filter(
    (property) => !(DIRECT_BOOKING_NEWEST_SLUGS as readonly string[]).includes(property.slug),
  );
  return [...newest, ...rest];
};
