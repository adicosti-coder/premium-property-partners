import { describe, expect, it } from "vitest";
import { OWNER_ADS_ZONES, ownerAdsPropertySchema, ownerAdsContactSchema, estimateOwnerAds, buildOwnerAdsData } from "./ownerAdsEstimate";
import { computeUnified } from "./unifiedCalculator";
import { validOwnerAdsProperty } from "../../supabase/functions/_shared/ownerAdsPolicy";

const input = { zone_key: "cetate", rooms: 2, surface_sqm: 55, location_mode: "local", intent: "hotelier" } as const;
describe("Pagina de reclame pentru proprietari", () => {
  it("acceptă exclusiv zonele din municipiu, nu Giroc/Dumbrăvița sau regional", () => {
    for (const zone of OWNER_ADS_ZONES) expect(validOwnerAdsProperty({ ...input, zone_key: zone.value })).toBe(true);
    for (const zone_key of ["giroc", "dumbravita", "regional", "alta-zona", "isho"]) expect(validOwnerAdsProperty({ ...input, zone_key })).toBe(false);
    expect(ownerAdsPropertySchema.safeParse({ ...input, location_mode: "regional" }).success).toBe(false);
  });
  it("refuză vânzarea în formularul exclusiv de administrare", () => {
    expect(validOwnerAdsProperty({ ...input, intent: "sale" })).toBe(false);
  });
  it("limitează numărul de camere și suprafața apartamentelor", () => {
    for (const rooms of [0, 5, 2.5]) expect(validOwnerAdsProperty({ ...input, rooms })).toBe(false);
    for (const surface_sqm of [14, 501, 55.5, NaN]) expect(validOwnerAdsProperty({ ...input, surface_sqm })).toBe(false);
  });
  it("folosește aceeași estimare ca instrumentul existent, cu ocupare 70%", () => {
    const expected = computeUnified({ type: "2-camere", zone: "central", surface: 55, parking: false, finish: "standard" });
    expect(estimateOwnerAds(input).result).toEqual(expected);
    expect(estimateOwnerAds(input).result.occupancy).toBe(0.7);
  });
  it("cere nume, mobil și acord înainte de cerere", () => {
    expect(ownerAdsContactSchema.safeParse({ name: "Ana", phone: "0722 123 456", consent: true }).success).toBe(true);
    for (const patch of [{ name: "A" }, { phone: "0256 123456" }, { consent: false }]) expect(ownerAdsContactSchema.safeParse({ name: "Ana", phone: "0722 123 456", consent: true, ...patch }).success).toBe(false);
  });
  it("transmite datele afișate fără a pretinde verificarea apartamentului", () => {
    const data = buildOwnerAdsData(input);
    expect(data.realtrust_net_min).toBe(estimateOwnerAds(input).result.netMin);
    expect(data.callback_within_hours).toBe(24);
    expect(data.estimate_verified).toBe(false);
    expect(data.surface_sqm).toBe(55);
  });
});