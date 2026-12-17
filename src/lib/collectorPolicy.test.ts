import { describe, expect, it } from "vitest";
import {
  describeFailureReason,
  isKnownBlockedHost,
  keywordScore,
  searchBudgetForHost,
  shouldHydrateDetail,
  sortKeywords,
} from "../../supabase/functions/scrape-prospects/collectorPolicy";
import { parseDetailFacts, parseImobiliareList } from "../../supabase/functions/scrape-prospects/portalParsers";

describe("collector repair policies (diagnostic 14–15 dec 2026)", () => {
  it("known Cloudflare-blocked hosts skip the doomed direct fetch", () => {
    expect(isKnownBlockedHost("https://www.imobiliare.ro/vanzare-apartamente/timisoara")).toBe(true);
    expect(isKnownBlockedHost("https://www.olx.ro/api/v1/offers/?query=x")).toBe(true);
    expect(isKnownBlockedHost("https://www.publi24.ro/anunturi/imobiliare/")).toBe(false);
    expect(isKnownBlockedHost("https://homezz.ro/vanzare-apartamente/timisoara-tm")).toBe(false);
    expect(isKnownBlockedHost("not a url")).toBe(false);
  });

  it("per-host search budget: OLX gets more samples, others stay capped", () => {
    expect(searchBudgetForHost("olx.ro")).toBe(4);
    expect(searchBudgetForHost("www.imobiliare.ro")).toBe(2);
    expect(searchBudgetForHost("publi24.ro")).toBe(2);
  });

  it("budget exhaustion is reported as budget, not as timeout", () => {
    expect(describeFailureReason("OLX", { status: 0, ok: false, len: 0, budget: true }))
      .toContain("buget proxy");
    expect(describeFailureReason("OLX", { status: 0, ok: false, len: 0, budget: true }))
      .not.toContain("Timeout / fără răspuns");
    expect(describeFailureReason("imobiliare.ro", { status: 0, ok: false, len: 0 }))
      .toContain("Timeout");
    expect(describeFailureReason("imobiliare.ro", { status: 402, ok: false, len: 0 }))
      .toContain("402");
  });

  it("proven keywords lead, recent winners rotate away, dead keywords sink", () => {
    const now = Date.parse("2026-12-15T08:00:00Z");
    const rows = [
      { keyword: "dead", platform: "OLX", success_count: 0, consecutive_zero: 7, last_zero_at: "2026-12-14T08:00:00Z" },
      { keyword: "winner-recent", platform: "OLX", success_count: 30, consecutive_zero: 0, last_success_at: "2026-12-15T06:00:00Z" },
      { keyword: "winner", platform: "OLX", success_count: 12, consecutive_zero: 0, last_success_at: "2026-12-13T08:00:00Z" },
      { keyword: "fresh", platform: "OLX", success_count: 0, consecutive_zero: 0 },
    ];
    expect(sortKeywords(rows, now).map((r) => r.keyword))
      .toEqual(["winner", "winner-recent", "fresh", "dead"]);
    expect(keywordScore(rows[2], now)).toBeGreaterThan(keywordScore(rows[0], now));
  });

  it("imobiliare.ro list cards carry price, surface, rooms and image; agencies dropped", () => {
    const html = [
      '{"id":111,"url":"/oferta/apartament-2-camere-iosefin-111222333","title":"Apartament 2 camere Iosefin","descriptionPreview":"Decomandat, centrala","location":"Iosefin, Timisoara","price":95000,"currency":"EUR","surface":54,"rooms":2,"sellerType":"private","image":"https://img.imobiliare.ro/foto1.jpg"}',
      '{"id":222,"url":"/oferta/apartament-3-camere-centru-222333444","title":"Agentie Centru","price":150000,"sellerType":"agency"}',
      '{"id":333,"url":"/oferta/garsoniera-complex-333444555","title":"Garsoniera Complex Studentesc","price":"450","currency":"EUR","suprafata":"32","camere":"1","sellerType":"private"}',
    ].join("");
    const rows = parseImobiliareList(html, 10);
    expect(rows.map((r) => r.url)).toEqual([
      "https://www.imobiliare.ro/oferta/apartament-2-camere-iosefin-111222333",
      "https://www.imobiliare.ro/oferta/garsoniera-complex-333444555",
    ]);
    expect(rows[0].markdown).toContain("Preț: 95000 EUR");
    expect(rows[0].markdown).toContain("Suprafață: 54 mp");
    expect(rows[0].markdown).toContain("2 camere");
    expect(rows[0].markdown).toContain("![](https://img.imobiliare.ro/foto1.jpg)");
    expect(rows[1].markdown).toContain("Preț: 450 EUR");
    expect(rows[1].markdown).toContain("Suprafață: 32 mp");
  });

  it("imobiliare.ro escaped/reordered cards still carry price, surface and image", () => {
    const html = [
      '{\\"id\\":444,\\"title\\":\\"Apartament 2 camere Girocului\\",\\"price\\":{\\"amount\\":88000,\\"currency\\":\\"EUR\\"},\\"surface\\":{\\"value\\":51},\\"rooms\\":2,\\"sellerType\\":\\"private\\",\\"url\\":\\"\\/oferta\\/apartament-2-camere-girocului-444555666\\",\\"image\\":\\"https:\\/\\/img.imobiliare.ro\\/foto2.jpg\\"}',
      '{"id":"555","price":120000,"url":"https://www.imobiliare.ro/oferta/apartament-3-camere-centru-555666777","title":"Centru","surface":70,"rooms":3,"sellerType":"developer"}',
    ].join("");
    const rows = parseImobiliareList(html, 10);
    expect(rows.map((r) => r.url)).toEqual([
      "https://www.imobiliare.ro/oferta/apartament-2-camere-girocului-444555666",
    ]);
    expect(rows[0].markdown).toContain("Preț: 88000 EUR");
    expect(rows[0].markdown).toContain("Suprafață: 51 mp");
    expect(rows[0].markdown).toContain("![](https://img.imobiliare.ro/foto2.jpg)");
  });

  it("detail hydration: blocked-host incomplete listings survive the soft time guard", () => {
    const base = { needsDetails: true, maxRuntimeMs: 42_000, hydratedThisQuery: 0 };
    // Inside the soft guard: hydrate as before, any host.
    expect(shouldHydrateDetail({ ...base, elapsedMs: 20_000, url: "https://www.publi24.ro/anunturi/x" })).toBe(true);
    // After the soft guard (search ate the budget): imobiliare.ro still hydrates.
    expect(shouldHydrateDetail({ ...base, elapsedMs: 38_000, url: "https://www.imobiliare.ro/oferta/x" })).toBe(true);
    // Other hosts keep the old guard.
    expect(shouldHydrateDetail({ ...base, elapsedMs: 38_000, url: "https://www.publi24.ro/anunturi/x" })).toBe(false);
    // Caps still bind: per-query limit and hard ceiling.
    expect(shouldHydrateDetail({ ...base, elapsedMs: 38_000, hydratedThisQuery: 2, url: "https://www.imobiliare.ro/oferta/x" })).toBe(false);
    expect(shouldHydrateDetail({ ...base, elapsedMs: 70_000, url: "https://www.imobiliare.ro/oferta/x" })).toBe(false);
    expect(shouldHydrateDetail({ ...base, needsDetails: false, elapsedMs: 1_000, url: "https://www.imobiliare.ro/oferta/x" })).toBe(false);
    // Anunțul/Publi24: direct detail fetch, higher per-query cap for phone/photos.
    expect(shouldHydrateDetail({ ...base, elapsedMs: 20_000, hydratedThisQuery: 5, url: "https://www.publi24.ro/anunturi/x" })).toBe(true);
    expect(shouldHydrateDetail({ ...base, elapsedMs: 20_000, hydratedThisQuery: 6, url: "https://www.anuntul.ro/anunt-vanzare-x" })).toBe(false);
  });

  it("cumulative success counts cannot pin the same keywords forever (16 dec 2026)", () => {
    const now = Date.parse("2026-12-16T06:00:00Z");
    const rows = [
      { keyword: "storia-winner-recent", platform: "Storia.ro", success_count: 541, consecutive_zero: 0, last_success_at: "2026-12-16T04:00:00Z" },
      { keyword: "storia-stale", platform: "Storia.ro", success_count: 12, consecutive_zero: 0, last_success_at: "2026-12-13T04:00:00Z" },
      { keyword: "olx-winner-recent", platform: "OLX", success_count: 287, consecutive_zero: 0, last_success_at: "2026-12-16T04:00:00Z" },
    ];
    // Recent mega-winners rotate behind a stale proven keyword.
    expect(sortKeywords(rows, now)[0].keyword).toBe("storia-stale");
    expect(keywordScore(rows[0], now)).toBeLessThan(keywordScore(rows[1], now));
  });

  it("detail facts come from the serialized payload, not only visible text", () => {
    const html = '<script type="application/ld+json">{"@type":"Offer","price":95000,"priceCurrency":"EUR","itemOffered":{"floorSize":{"value":54},"numberOfRooms":2}}</script>'
      + '{\\"phone\\":\\"0722 123 456\\",\\"image\\":\\"https:\\/\\/img.imobiliare.ro\\/detail1.jpg\\"}';
    const facts = parseDetailFacts(html);
    expect(facts.price).toBe(95000);
    expect(facts.size).toBe(54);
    expect(facts.rooms).toBe(2);
    expect(facts.phone).toBe("0722123456");
    expect(facts.images).toContain("https://img.imobiliare.ro/detail1.jpg");
  });
});
