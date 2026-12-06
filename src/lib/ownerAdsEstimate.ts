import { z } from "zod";
import { roMobileField } from "./phoneField";
import { computeUnified, applyScenario, monthlyProjection, type UnifiedZoneValue } from "./unifiedCalculator";
import { OWNER_ADS_SOURCE, OWNER_ADS_ZONES, validOwnerAdsProperty } from "../../supabase/functions/_shared/ownerAdsPolicy";

export { OWNER_ADS_SOURCE, OWNER_ADS_ZONES };
export const ownerAdsPropertySchema = z.object({
  zone_key: z.string(),
  rooms: z.number().int().min(1).max(4),
  surface_sqm: z.number().int().min(15, "Minimum 15 m²").max(500, "Maximum 500 m²"),
  location_mode: z.literal("local"),
  intent: z.literal("hotelier"),
}).refine(validOwnerAdsProperty, "Selectează o zonă din Timișoara");
export const ownerAdsContactSchema = z.object({
  name: z.string().trim().min(2, "Introdu numele (minimum 2 caractere)").max(80).regex(/^[^<>\r\n]+$/, "Introdu un nume valid"),
  phone: roMobileField("Introdu un număr mobil valid, de exemplu 0722 123 456"),
  consent: z.literal(true, { errorMap: () => ({ message: "Este necesar acordul pentru a te contacta despre ofertă" }) }),
});
export type OwnerAdsProperty = z.infer<typeof ownerAdsPropertySchema>;
export function estimateOwnerAds(raw: OwnerAdsProperty) {
  const input = ownerAdsPropertySchema.parse(raw);
  const zone = OWNER_ADS_ZONES.find(z => z.value === input.zone_key);
  if (!zone) throw new Error("Invalid zone");
  const type = input.rooms === 1 ? "garsoniera" : input.rooms === 2 ? "2-camere" : "3-camere";
  // Four-room apartments use the existing three-room profile, adjusted for surface.
  const result = computeUnified({ type, zone: zone.profile as UnifiedZoneValue, surface: input.surface_sqm, parking: false, finish: "standard" });
  const scenario = applyScenario(result);
  return { zone, type, result, scenario, months: monthlyProjection(scenario) };
}
export function buildOwnerAdsData(input: OwnerAdsProperty) {
  const { zone, type, result } = estimateOwnerAds(input);
  return {
    ...input, calculator_kind: "unified", input_mode: "manual", property_type: type,
    property_type_label: `${input.rooms} ${input.rooms === 1 ? "cameră" : "camere"}`,
    location: `Timișoara · ${zone.label}`, zone: zone.label, service_tag: "[Administrare Locală]",
    classic_rent: result.classicRent, nightly_rate: result.nightlyRate, occupancy: result.occupancy,
    realtrust_net: result.netMid, realtrust_net_min: result.netMin, realtrust_net_max: result.netMax,
    lead_tag: "Ofertă administrare · Reclame Timișoara", intent_label: "Administrare regim hotelier",
    callback_within_hours: 24, estimate_verified: false,
  };
}