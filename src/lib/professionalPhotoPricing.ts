export const PROFESSIONAL_PHOTO_TIERS = [
  { rooms: "studio", total: 150, owner: 75, realTrust: 75 },
  { rooms: "two", total: 200, owner: 100, realTrust: 100 },
  { rooms: "threePlus", total: 300, owner: 150, realTrust: 150 },
] as const;

export function professionalPhotoPricingText(language: "ro" | "en") {
  const labels = language === "ro"
    ? ["Studio / 1 cameră", "2 camere", "3 camere și mai multe"]
    : ["Studio / 1 room", "2 rooms", "3 rooms and more"];
  const tiers = PROFESSIONAL_PHOTO_TIERS.map((tier, index) => language === "ro"
    ? `${labels[index]}: ${tier.total} € total (${tier.owner} € proprietar / ${tier.realTrust} € RealTrust)`
    : `${labels[index]}: €${tier.total} total (€${tier.owner} owner / €${tier.realTrust} RealTrust)`);
  return `${tiers.join("; ")}. ${language === "ro" ? "O singură dată, la toate pachetele." : "One-off, for all packages."}`;
}