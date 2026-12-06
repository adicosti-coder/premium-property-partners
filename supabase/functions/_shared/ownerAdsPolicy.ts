export const OWNER_ADS_SOURCE = "calculator_unificat_proprietari_timisoara";
export const OWNER_ADS_ZONES = [
  { value: "cetate", label: "Centru / Cetate", profile: "central" },
  { value: "iosefin", label: "Iosefin", profile: "central" },
  { value: "elisabetin", label: "Elisabetin", profile: "central" },
  { value: "fabric", label: "Fabric", profile: "alta-zona" },
  { value: "circumvalatiunii", label: "Circumvalațiunii", profile: "alta-zona" },
  { value: "aradului", label: "Calea Aradului", profile: "alta-zona" },
  { value: "torontalului", label: "Calea Torontalului", profile: "torontalului" },
  { value: "complex-studentesc", label: "Complex Studențesc", profile: "complex-studentesc" },
  { value: "take-ionescu", label: "Take Ionescu / Tipografilor", profile: "vivalia" },
  { value: "soarelui", label: "Soarelui", profile: "alta-zona" },
  { value: "girocului", label: "Calea Girocului (Timișoara)", profile: "alta-zona" },
  { value: "lipovei", label: "Lipovei", profile: "alta-zona" },
  { value: "buziasului", label: "Calea Buziașului", profile: "alta-zona" },
  { value: "freidorf", label: "Freidorf", profile: "alta-zona" },
  { value: "mehala", label: "Mehala", profile: "alta-zona" },
  { value: "blascovici", label: "Blașcovici", profile: "alta-zona" },
] as const;

/** Strict rules for the ads-only apartment request; used on both sides. */
export function validOwnerAdsProperty(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return OWNER_ADS_ZONES.some(z => z.value === v.zone_key)
    && typeof v.rooms === "number" && Number.isInteger(v.rooms) && v.rooms >= 1 && v.rooms <= 4
    && typeof v.surface_sqm === "number" && Number.isInteger(v.surface_sqm) && v.surface_sqm >= 15 && v.surface_sqm <= 500
    && v.location_mode === "local" && v.intent === "hotelier";
}