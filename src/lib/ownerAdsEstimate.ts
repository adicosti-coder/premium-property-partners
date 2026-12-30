import { z } from "zod";
import { roMobileField } from "./phoneField";
import { computeUnified, applyScenario, monthlyProjection, type UnifiedZoneValue } from "./unifiedCalculator";
import { OWNER_ADS_SOURCE, OWNER_ADS_ZONES, OWNER_ADS_MIN_ROOMS, OWNER_ADS_MAX_ROOMS, OWNER_ADS_ROOM_OPTIONS, OWNER_ADS_MIN_SURFACE_SQM, OWNER_ADS_MAX_SURFACE_SQM, validOwnerAdsProperty } from "../../supabase/functions/_shared/ownerAdsPolicy";

export { OWNER_ADS_SOURCE, OWNER_ADS_ZONES, OWNER_ADS_MIN_ROOMS, OWNER_ADS_MAX_ROOMS, OWNER_ADS_ROOM_OPTIONS, OWNER_ADS_MIN_SURFACE_SQM, OWNER_ADS_MAX_SURFACE_SQM };
export const OWNER_ADS_DEFAULT = { zone_key: "circumvalatiunii", rooms: 2, surface_sqm: 55, location_mode: "local", intent: "hotelier" } as const;
export const ownerAdsPropertySchema = z.object({
  zone_key: z.string(),
  rooms: z.number().int().min(OWNER_ADS_MIN_ROOMS).max(OWNER_ADS_MAX_ROOMS),
  surface_sqm: z.number().int().min(OWNER_ADS_MIN_SURFACE_SQM, "Minimum " + OWNER_ADS_MIN_SURFACE_SQM + " m²").max(OWNER_ADS_MAX_SURFACE_SQM, "Maximum " + OWNER_ADS_MAX_SURFACE_SQM + " m²"),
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

/** Only match literal area/address evidence, never the broader income profile. */
const AREA_PATTERNS: Record<string, RegExp> = {
  cetate: /cetate|ultracentral|fructus|gheorghe laz[aă]r/i,
  iosefin: /iosefin|regele carol|pia[tț]a maria/i,
  elisabetin: /elisabetin/i,
  fabric: /fabric|simion b[aă]rnu[tț]iu/i,
  circumvalatiunii: /circumvala[tț]iunii|city of mara|nordone/i,
  aradului: /aradului/i,
  torontalului: /torontalului|ateneo|apicultorilor/i,
  "complex-studentesc": /complex studen[tț]esc/i,
  "take-ionescu": /take ionescu|tipografilor|vivalia/i,
  soarelui: /soarelui/i,
  girocului: /girocului|mare[sș]al constantin prezan/i,
  lipovei: /lipovei/i,
  buziasului: /buzia[sș]ului/i,
  freidorf: /freidorf/i,
  mehala: /mehala/i,
  blascovici: /bla[sș]covici/i,
};
export function matchOwnerAdsProperties<T extends { name: string; location: string; isActive?: boolean }>(zone: string, list: T[]): T[] {
  const pattern = AREA_PATTERNS[zone];
  return pattern ? list.filter(p => p.isActive !== false && pattern.test(`${p.name} ${p.location}`)).slice(0, 2) : [];
}

export function buildOwnerAdsWhatsappMessage(input: OwnerAdsProperty, english = false) {
  const { zone, result } = estimateOwnerAds(input);
  const format = (n: number) => Math.round(n).toLocaleString(english ? "en-GB" : "ro-RO");
  return english
    ? `Hello! I would like a management offer for my apartment in Timișoara, ${zone.label}. ${input.rooms} rooms · ${input.surface_sqm} m². Estimated net income: €${format(result.netMin)}–${format(result.netMax)}/month; typical long-term rent: €${format(result.classicRent)}/month. These are indicative figures; I would like to verify them for my apartment.`
    : `Bună! Vreau oferta de administrare pentru apartamentul meu din Timișoara, ${zone.label}. ${input.rooms} camere · ${input.surface_sqm} m². Venit net estimat: ${format(result.netMin)}–${format(result.netMax)} €/lună; chirie clasică tipică: ${format(result.classicRent)} €/lună. Cifrele sunt orientative; vreau să le verificăm pentru apartamentul meu.`;
}

export function buildOwnerAdsNotification(input: OwnerAdsProperty, name: string, phone: string, leadId: string, reportToken: string) {
  const data = buildOwnerAdsData(input);
  return {
    nume: name, telefon: phone, zona: data.location, location_mode: "local", numar_camere: input.rooms,
    property_type: data.property_type, property_type_label: data.property_type_label, suprafata_mp: input.surface_sqm,
    venit_estimat_min: Math.round(data.realtrust_net_min), venit_estimat_max: Math.round(data.realtrust_net_max),
    chirie_clasica: Math.round(data.classic_rent), venit_net_realtrust: Math.round(data.realtrust_net),
    tarif_noapte: Math.round(data.nightly_rate), grad_ocupare: data.occupancy,
    sursa: OWNER_ADS_SOURCE, calculator_kind: "unified", lead_id: leadId, report_token: reportToken,
  };
}