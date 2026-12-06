import { describe, expect, it } from "vitest";
import { OWNER_ADS_DEFAULT, OWNER_ADS_ZONES, ownerAdsPropertySchema, ownerAdsContactSchema, estimateOwnerAds, buildOwnerAdsData, buildOwnerAdsWhatsappMessage, buildOwnerAdsNotification, matchOwnerAdsProperties } from "./ownerAdsEstimate";
import { computeUnified } from "./unifiedCalculator";
import { validOwnerAdsProperty } from "../../supabase/functions/_shared/ownerAdsPolicy";

const input = { zone_key: "cetate", rooms: 2, surface_sqm: 55, location_mode: "local", intent: "hotelier" } as const;
describe("Pagina de reclame pentru proprietari", () => {
  it("pornește cu o estimare validă fără completarea formularului", () => {
    const initial = estimateOwnerAds(OWNER_ADS_DEFAULT).result;
    expect(initial.netMin).toBeGreaterThan(0);
    expect(initial.classicRent).toBeGreaterThan(0);
    expect(OWNER_ADS_DEFAULT.zone_key).toBe("circumvalatiunii");
  });
  it("comparația tipică urmează aceeași zonă, camere și suprafață ca motorul existent", () => {
    const changed = { ...input, zone_key: "torontalului", rooms: 3, surface_sqm: 90 };
    expect(estimateOwnerAds(changed).result.classicRent).toBe(computeUnified({ type: "3-camere", zone: "torontalului", surface: 90, parking: false, finish: "standard" }).classicRent);
  });
  it("alternativa WhatsApp include proprietatea și intervalul afișat", () => {
    const result = estimateOwnerAds(input).result;
    const message = buildOwnerAdsWhatsappMessage(input);
    expect(message).toContain("Centru / Cetate");
    expect(message).toContain("2 camere · 55 m²");
    expect(message).toContain(`${Math.round(result.netMin).toLocaleString("ro-RO")}–${Math.round(result.netMax).toLocaleString("ro-RO")}`);
  });
  it("confirmarea automată trimite cifrele actuale și dovada cererii salvate", () => {
    const notification = buildOwnerAdsNotification(input, "Ana", "0722123456", "lead-id", "report-token");
    expect(notification).toMatchObject({ lead_id: "lead-id", report_token: "report-token", numar_camere: 2, suprafata_mp: 55, sursa: "calculator_unificat_proprietari_timisoara" });
    expect(notification.chirie_clasica).toBe(Math.round(estimateOwnerAds(input).result.classicRent));
  });
  it("exemplele rămân în zona aleasă, fără substituirea Iosefin cu Cetate", () => {
    const list = [{ name: "Sunset", location: "Calea Circumvalațiunii 1" }, { name: "Fructus", location: "Gheorghe Lazăr 24" }, { name: "Ateneo", location: "Torontalului 104K" }, { name: "Inactiv", location: "Circumvalațiunii 2", isActive: false }];
    expect(matchOwnerAdsProperties("circumvalatiunii", list)).toEqual([list[0]]);
    expect(matchOwnerAdsProperties("torontalului", list)).toEqual([list[2]]);
    expect(matchOwnerAdsProperties("iosefin", list)).toEqual([]);
  });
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