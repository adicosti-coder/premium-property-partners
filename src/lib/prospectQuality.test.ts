import { describe, expect, it } from "vitest";
import { AGENCY_EXCLUSION_REASON, isAgencyExcluded, assessProspect, canonicalZone, cleanCollectedText, cleanTitle, decodeHtmlEntities, isSameProspectDuplicate, phoneDedupKey, pickMedianSource, prospectDuplicateKey, MEDIAN_MIN_SAMPLE } from "../../supabase/functions/_shared/prospectQuality";

const real = { title: "Apartament 2 camere Circumvalatiunii, proprietar", source_url: "https://www.storia.ro/ro/oferta/apartament-2-camere-IDabc1", source_platform: "Storia.ro", category: "vanzare" as const, price: 110000, size: 55, rooms: 2, zone: "circumvalatiunii", last_seen_at: new Date() };

describe("prospect data quality", () => {
  it("rejects category/search pages", () => {
    const r = assessProspect({ title: "Apartamente de vanzare Timisoara Timis • Anunturi, oferte, preturi", source_url: "https://www.publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/timis/timisoara/", category: "vanzare" });
    expect(r.status).toBe("junk");
    expect(r.flags).toContain("search_results_url");
  });
  it("accepts a real listing and makes it median-eligible", () => {
    const r = assessProspect(real);
    expect(r.status).toBe("ok");
    expect(r.pricePerSqm).toBe(2000);
    expect(r.zone).toBe("Circumvalațiunii");
    expect(r.medianEligible).toBe(true);
  });
  it("rejects disabled sources on insert", () => {
    expect(assessProspect({ ...real, source_platform: "BursaImobiliara.ro" }).status).toBe("junk");
    expect(assessProspect({ ...real, source_platform: "Facebook Marketplace" }).flags).toContain("source_disabled");
    expect(assessProspect({ ...real, source_platform: "Homezz.ro" }).status).toBe("ok");
  });
  it("nulls outliers and known confusions", () => {
    expect(assessProspect({ ...real, price: 5.3e18 }).price).toBeNull();
    const same = assessProspect({ ...real, price: 3274, size: 3274 });
    expect([same.price, same.size, same.status]).toEqual([null, null, "review"]);
    expect(assessProspect({ ...real, size: 2, rooms: 2 }).flags).toContain("size_equals_rooms");
    expect(assessProspect({ ...real, price: 1950 }).flags).toContain("price_looks_per_sqm");
    expect(assessProspect({ ...real, title: ".css-6sc5zs{display:block;width:100%;}" }).status).toBe("junk");
  });
  it("normalizes zones without merging Centru and Cetate", () => {
    expect(canonicalZone("zona-aradului")).toBe("Calea Aradului");
    expect(canonicalZone("Aradului")).toBe("Calea Aradului");
    expect(canonicalZone("Șagului")).toBe("Calea Șagului");
    expect(canonicalZone("Complexul Studențesc")).toBe("Complex Studențesc");
    expect(canonicalZone("Mosnița")).toBe("Moșnița");
    expect(canonicalZone("Kuncz")).toBe("Kuntz");
    expect(canonicalZone("Centru")).toBe("Centru");
    expect(canonicalZone("Cetate")).toBe("Cetate");
  });
  it("marks duplicates and builds a stable dedup key", () => {
    expect(assessProspect({ ...real, duplicate_of: "x" }).status).toBe("duplicate");
    expect(phoneDedupKey("+40722000000", "aradului", 2, 54)).toBe(phoneDedupKey("+40722000000", "aradului", 2, 56));
  });
  it("expires listings not seen for over 90 days", () => {
    const now = new Date("2026-12-11");
    expect(assessProspect({ ...real, last_seen_at: "2026-09-01" }, { now }).status).toBe("stale");
    expect(assessProspect({ ...real, last_seen_at: "2026-11-30" }, { now }).status).toBe("ok");
  });
  it("uses collected medians only from 10 clean rows, else the external index", () => {
    expect(pickMedianSource(Array(MEDIAN_MIN_SAMPLE - 1).fill(2000), 1997, true)).toEqual({ eurSqm: 1997, source: "external_index", n: 9 });
    expect(pickMedianSource(Array(10).fill(2100), 1997, true)).toEqual({ eurSqm: 2100, source: "collected", n: 10 });
  });
  it("never selects an all-room median even above the threshold", () => {
    expect(pickMedianSource(Array(17).fill(2096), 1807, false)).toEqual({ eurSqm: 1807, source: "external_index", n: 17 });
    expect(pickMedianSource(Array(17).fill(2096), null, false).eurSqm).toBeNull();
  });
  it("returns null without an external index below the threshold", () => {
    expect(pickMedianSource(Array(9).fill(2000), null, true).eurSqm).toBeNull();
  });
  it("keeps the full title without an artificial ellipsis", () => {
    const long = "Apartament ".repeat(30);
    expect(cleanTitle(long).endsWith("...")).toBe(false);
    expect(cleanTitle(long).length).toBeGreaterThan(200);
  });
  it("excludes clear agencies from the queue and medians (owner policy 13 Dec 2026)", () => {
    const byClass = assessProspect({ ...real, seller_type: "agentie" });
    expect([byClass.status, byClass.medianEligible]).toEqual(["agency", false]);
    expect(byClass.flags).toContain("agency_excluded");
    expect(assessProspect({ ...real, seller_type: "de_verificat", phone_blocklisted: true }).status).toBe("agency");
    expect(AGENCY_EXCLUSION_REASON).toBe("agenție — exclus din catalog");
  });
  it("keeps uncertain and private-owner listings for human moderation", () => {
    const uncertain = assessProspect({ ...real, seller_type: "de_verificat" });
    expect([uncertain.status, uncertain.medianEligible]).toEqual(["ok", true]);
    expect(assessProspect({ ...real, seller_type: "privat", phone_blocklisted: true }).status).toBe("ok");
    expect(isAgencyExcluded({ seller_type: "agentie", private_confirmed_at: "2026-12-01T10:00:00Z" })).toBe(false);
    expect(assessProspect({ ...real, seller_type: null }).flags).not.toContain("agency_excluded");
  });
  it("decodes HTML entities at collection, including double-encoded and hex", () => {
    expect(cleanTitle("Zona Calea Şagului de &#238;nchiriat &amp; mobilat")).toBe("Zona Calea Şagului de închiriat & mobilat");
    expect(cleanTitle("Apartament de &amp;#238;nchiriat")).toBe("Apartament de închiriat");
    expect(decodeHtmlEntities("&#xEE;nchiriere &icirc;n Iosefin &euro;")).toBe("închiriere în Iosefin €");
    expect(cleanCollectedText("Descriere &#537;i zon&#259;")).toBe("Descriere și zonă");
    expect(decodeHtmlEntities("cod invalid &#999999999; ramane")).toBe("cod invalid &#999999999; ramane");
  });
  it("keys a republished duplicate by owner, price, rooms, zone and category", () => {
    const a = { phone: "+40722000000", price: 98000, rooms: 2, zone: "Iosefin", category: "vanzare", size: 54 };
    const b = { phone: "0722000000", price: 98000, rooms: 2, zone: "iosefin", category: "vanzare", size: 55 };
    expect(prospectDuplicateKey(a)).toBe(prospectDuplicateKey(b));
    expect(isSameProspectDuplicate(a, b)).toBe(true);
    // Alt apartament al aceluiași proprietar: suprafață clar diferită.
    expect(isSameProspectDuplicate(a, { ...b, size: 72 })).toBe(false);
    expect(isSameProspectDuplicate(a, { ...b, price: 99000 })).toBe(false);
    expect(isSameProspectDuplicate(a, { ...b, category: "inchiriere" })).toBe(false);
    // Date incomplete: nu ghicim duplicatul.
    expect(prospectDuplicateKey({ ...a, phone: null })).toBeNull();
    expect(prospectDuplicateKey({ ...a, zone: null })).toBeNull();
    expect(prospectDuplicateKey({ ...a, rooms: null })).toBeNull();
  });
  it("keeps junk, duplicate and stale ahead of the agency status", () => {
    const old = new Date(Date.now() - 120 * 86_400_000);
    expect(assessProspect({ ...real, seller_type: "agentie", last_seen_at: old }).status).toBe("stale");
    expect(assessProspect({ ...real, seller_type: "agentie", duplicate_of: "x" }).status).toBe("duplicate");
  });
});
