/**
 * Grila foto aprobată (Adrian, 19 dec 2026): 50/50 proprietar /
 * RealTrust la toate pachetele, total + TVA pe trepte de camere.
 * Suma fixă de 180 € e respinsă; vezi photoGridGuard.test.ts.
 */
export const PROFESSIONAL_PHOTO_TIERS = [
  { rooms: "studio", total: 150, owner: 75, realTrust: 75, vatExclusive: true },
  { rooms: "two", total: 200, owner: 100, realTrust: 100, vatExclusive: true },
  { rooms: "threePlus", total: 300, owner: 150, realTrust: 150, vatExclusive: true },
] as const;

export function professionalPhotoPricingText(language: "ro" | "en") {
  const labels = language === "ro"
    ? ["Studio / 1 cameră", "2 camere", "3 camere și mai multe"]
    : ["Studio / 1 room", "2 rooms", "3 rooms and more"];
  const tiers = PROFESSIONAL_PHOTO_TIERS.map((tier, index) => language === "ro"
    ? `${labels[index]}: ${tier.total} € + TVA total (${tier.owner} € + TVA proprietar / ${tier.realTrust} € + TVA RealTrust)`
    : `${labels[index]}: €${tier.total} + VAT total (€${tier.owner} + VAT owner / €${tier.realTrust} + VAT RealTrust)`);
  return `${tiers.join("; ")}. ${language === "ro" ? "O singură dată, la toate pachetele." : "One-off, for all packages."}`;
}