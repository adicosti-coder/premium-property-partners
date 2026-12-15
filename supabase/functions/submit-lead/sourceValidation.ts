const VALID_SOURCES = [
  "calculator", "quick_form", "lead_capture_form",
  "rental-calculator", "advanced-rental-calculator", "city_of_mara_landing",
  "pagina_contact", "evaluare_gratuita", "analiza_anunt",
  "whatsapp_viewing", "calculator_unificat_investitii", "calculator_unificat_oaspeti",
  "calculator_unificat_rapid_investitii", "calculator_unificat_manual",
  "calculator_unificat_link", "calculator_unificat_foto",
  "calculator_roi_widget", "pre_calc_owner", "pentru_proprietari_precalc",
  "homepage_owners_teaser",
  "calculator_unificat_proprietari_timisoara",
];

const SOURCE_ALIASES: Record<string, string> = {
  // Legacy browsers keep working, but a public source can no longer select the hot-lead branch.
  apel_2_minute: "pagina_contact",
};

/** Keep known attribution intact; never persist an arbitrary caller-provided source. */
export function normalizeLeadSource(value: unknown): string {
  if (typeof value !== "string") return "calculator";
  const normalized = SOURCE_ALIASES[value] ?? value;
  return VALID_SOURCES.includes(normalized) ? normalized : "calculator";
}
