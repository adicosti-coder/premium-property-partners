export const OWNER_ADS_SOURCE = "calculator_unificat_proprietari_timisoara";
/** Single source of truth: estimate and offer request share these rules. */
export const OWNER_ADS_MIN_ROOMS = 1;
export const OWNER_ADS_MAX_ROOMS = 4;
export const OWNER_ADS_ROOM_OPTIONS = [1, 2, 3, 4] as const;
export const OWNER_ADS_MIN_SURFACE_SQM = 15;
export const OWNER_ADS_MAX_SURFACE_SQM = 500;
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
    && typeof v.rooms === "number" && Number.isInteger(v.rooms) && v.rooms >= OWNER_ADS_MIN_ROOMS && v.rooms <= OWNER_ADS_MAX_ROOMS
    && typeof v.surface_sqm === "number" && Number.isInteger(v.surface_sqm) && v.surface_sqm >= OWNER_ADS_MIN_SURFACE_SQM && v.surface_sqm <= OWNER_ADS_MAX_SURFACE_SQM
    && v.location_mode === "local" && v.intent === "hotelier";
}