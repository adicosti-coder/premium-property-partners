/**
 * `bookings.property_id` este întreg (schema veche), iar `properties.id` este UUID.
 * Maparea folosită deja de pagina Oaspeți și de instrumentele vocale: primele 8
 * cifre hex ale UUID-ului, modulo 1.000.000. O singură definiție, ca rezervările
 * scrise dintr-un loc să fie citite din celelalte — niciodată un id hardcodat.
 */
export function getLegacyBookingPropertyId(propertyId: string): number | null {
  const compactId = propertyId.replace(/-/g, "").slice(0, 8);
  const parsed = Number.parseInt(compactId, 16);
  return Number.isNaN(parsed) ? null : parsed % 1000000;
}
