import { describe, expect, it } from "vitest";
import {
  anuntulSearchUrls,
  dedupeDirectIntentQueries,
  describeFailureReason,
  directIntentKey,
  directSearchPages,
  imobiliareSearchUrl,
  existingUrlKey,
  isAuctionCategoryPage,
  isKnownBlockedHost,
  keywordScore,
  mergeAnuntulCards,
  mergeRotatedPageResults,
  prioritizeSlowDirectQueries,
  prioritizeUnknownCards,
  searchBudgetForHost,
  shouldHydrateDetail,
  selectRunQueries,
  COLLECTOR_BATCH_SIZE,
  queriesToStart,
  runTwoPassCards,
  shouldRetryAnuntulRead,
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
    // 20 Dec 2026: synthetic Firecrawl refusal (daily cap 156/160, monthly
    // balance 3,580/5,000) was reported as "proxy no credits" and opened an
    // incident asking to add credits. The real cause must be named, and
    // only genuine provider/monthly failures keep the HTTP 402 wording.
    const dailyCap = describeFailureReason("imobiliare.ro", { status: 402, ok: false, len: 0, reasonKind: "daily_cap" });
    expect(dailyCap).toContain("plafonul zilnic intern");
    expect(dailyCap).not.toContain("nu mai are credite");
    expect(dailyCap).not.toContain("HTTP 402");
    const reserve = describeFailureReason("imobiliare.ro", { status: 402, ok: false, len: 0, reasonKind: "daily_reserve" });
    expect(reserve).toContain("felia zilnică");
    expect(reserve).not.toContain("HTTP 402");
    expect(describeFailureReason("imobiliare.ro", { status: 402, ok: false, len: 0, reasonKind: "paused_402" }))
      .toContain("HTTP 402");
    expect(describeFailureReason("imobiliare.ro", { status: 402, ok: false, len: 0, reasonKind: "monthly_cap" }))
      .toContain("cota lunară");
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
    // 27 Dec 2026: no hydration starts past the soft runtime budget —
    // the +20 s grace is for cheap processing of already-read cards.
    // 26 Dec 12:00 run: search ended ~26 s, first detail ended 48 s;
    // the second hydration starting there ate the grace (ended 64 s)
    // and the other ~13 read cards were rejected buget_timp_expirat.
    expect(shouldHydrateDetail({ ...base, elapsedMs: 41_999, url: "https://www.imobiliare.ro/oferta/x" })).toBe(true);
    expect(shouldHydrateDetail({ ...base, elapsedMs: 42_000, url: "https://www.imobiliare.ro/oferta/x" })).toBe(false);
    expect(shouldHydrateDetail({ ...base, elapsedMs: 48_000, hydratedThisQuery: 1, url: "https://www.imobiliare.ro/oferta/x" })).toBe(false);
    expect(shouldHydrateDetail({ ...base, elapsedMs: 61_000, url: "https://www.olx.ro/d/oferta/x" })).toBe(false);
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

describe("direct-portal page rotation (diagnostic 19 dec 2026)", () => {
  const slot = (n: number) => n * 6 * 3_600_000 + 60_000;

  it("Storia reads page 1 plus a rotating page 2/3; explicit page wins", () => {
    expect(directSearchPages("Storia.ro", 1, slot(0))).toEqual([1, 2]);
    expect(directSearchPages("Storia.ro", 1, slot(1))).toEqual([1, 3]);
    expect(directSearchPages("Storia.ro", 1, slot(2))).toEqual([1, 2]);
    expect(directSearchPages("Storia.ro", 3, slot(0))).toEqual([3]);
  });

  it("imobiliare.ro reads one page rotating 1-2-1-3; explicit page wins", () => {
    expect([0, 1, 2, 3, 4].map((n) => directSearchPages("imobiliare.ro", 1, slot(n))[0]))
      .toEqual([1, 2, 1, 3, 1]);
    expect(directSearchPages("imobiliare.ro", 2, slot(0))).toEqual([2]);
  });

  it("imobiliare.ro URL sorts newest first and pages with page=, not pagina=", () => {
    // Diagnostic 22 dec 2026: &pagina=2/3 was ignored by the portal, so
    // every rotated run re-read page 1 (16 distinct cards in 36 h, 0 new).
    expect(imobiliareSearchUrl("vanzare", "apartamente", 1)).toBe(
      "https://www.imobiliare.ro/vanzare-apartamente/judetul-timis/timisoara?tip_proprietar=persoana-fizica&sort=latest",
    );
    expect(imobiliareSearchUrl("vanzare", "apartamente", 2)).toContain("&page=2");
    expect(imobiliareSearchUrl("inchirieri", "apartamente", 3)).toContain("&page=3");
    expect(imobiliareSearchUrl("vanzare", "apartamente", 2)).not.toContain("pagina=");
  });

  it("imobiliare.ro rent leads on odd slots so it is not deferred every run", () => {
    const queries = [
      { platform: "imobiliare.ro", query: "apartament vanzare timisoara proprietar" },
      { platform: "OLX", query: "apartament vanzare timisoara proprietar" },
      { platform: "imobiliare.ro", query: "apartament de inchiriat timisoara proprietar" },
    ];
    expect(dedupeDirectIntentQueries(queries, slot(0)).map((q) => q.query)).toEqual([
      "apartament vanzare timisoara proprietar",
      "apartament vanzare timisoara proprietar",
      "apartament de inchiriat timisoara proprietar",
    ]);
    expect(dedupeDirectIntentQueries(queries, slot(1))[0].query)
      .toBe("apartament de inchiriat timisoara proprietar");
  });

  it("merge reserves slots for cards only the rotating page brought", () => {
    const first = Array.from({ length: 15 }, (_, i) => ({ url: `https://x.ro/a${i}` }));
    const rotated = Array.from({ length: 15 }, (_, i) => ({ url: `https://x.ro/b${i}` }));
    const merged = mergeRotatedPageResults(first, rotated, 15);
    expect(merged).toHaveLength(15);
    expect(merged.filter((r) => r.url.includes("/b"))).toHaveLength(5);
    expect(merged.filter((r) => r.url.includes("/a"))).toHaveLength(10);
    // Overlap between pages is deduped, never double-counted.
    const overlap = mergeRotatedPageResults(first, first.slice(0, 5), 15);
    expect(new Set(overlap.map((r) => r.url)).size).toBe(overlap.length);
  });

  it("keywords differing only by zone are the same direct search", () => {
    const queries = [
      { platform: "Storia.ro", query: "apartament vanzare lipovei timisoara proprietar" },
      { platform: "Storia.ro", query: "apartament vanzare cetate timisoara proprietar" },
      { platform: "Storia.ro", query: "apartament de inchiriat timisoara proprietar" },
      { platform: "imobiliare.ro", query: "apartament 2 camere proprietar timisoara" },
      { platform: "imobiliare.ro", query: "apartament 3 camere proprietar timisoara" },
      { platform: "imobiliare.ro", query: "apartament vanzare timisoara proprietar pagina 2" },
      { platform: "Publi24", query: "apartament vanzare lipovei timisoara proprietar" },
      { platform: "Publi24", query: "apartament vanzare cetate timisoara proprietar" },
    ];
    expect(dedupeDirectIntentQueries(queries).map((q) => q.query)).toEqual([
      "apartament vanzare lipovei timisoara proprietar",
      "apartament de inchiriat timisoara proprietar",
      "apartament 2 camere proprietar timisoara",
      "apartament vanzare timisoara proprietar pagina 2",
      "apartament vanzare lipovei timisoara proprietar",
      "apartament vanzare cetate timisoara proprietar",
    ]);
    expect(directIntentKey("Anunturi-Imobiliare.ro", "apartament vanzare timisoara")).toBeNull();
  });
});

describe("imobiliare.ro fetched cards are not discarded (diagnostic 19 dec 2026)", () => {
  it("slow proxy-bound direct queries start in the first batch, order stable", () => {
    const queries = [
      { platform: "Publi24", query: "a" },
      { platform: "Homezz.ro", query: "b" },
      { platform: "imobiliare.ro", query: "c" },
      { platform: "Storia.ro", query: "d" },
      { platform: "OLX", query: "e" },
      { platform: "Anunturi-Imobiliare.ro", query: "f" },
    ];
    expect(prioritizeSlowDirectQueries(queries).map((q) => q.query))
      .toEqual(["c", "e", "a", "b", "d", "f"]);
  });

  it("two-pass: hydration started before 42 s failing HTTP 500 past the grace rejects no read card (29 dec 2026, 06:00)", async () => {
    // Live shape 29 dec 2026, imobiliare.ro 06:00 run: HTTP 500,
    // failures 2, 10 buget_timp_expirat, 0 new — a detail hydration
    // started inside the soft budget consumed the +20 s grace and
    // the cards behind it, already read through the paid proxy,
    // were discarded unprocessed. Two-pass: pass 1 cheap-processes
    // every card first, pass 2 hydrates in the remaining budget.
    const cards = Array.from({ length: 15 }, (_, i) => ({
      url: `https://www.imobiliare.ro/oferta/apartament-${100000000 + i}`,
      ownerList: true,
    }));
    let elapsedMs = 30_000; // proxy search done at 30 s of the 42 s budget
    const events: string[] = [];
    const rejected: Record<string, number> = {};
    const result = await runTwoPassCards<(typeof cards)[number], { url: string }>(cards, {
      processCheap: async (card, queueHydration) => {
        elapsedMs += 100; // cheap card processing + save
        events.push(`cheap:${card.url}`);
        queueHydration({ url: card.url });
      },
      shouldHydrate: (job, hydratedThisQuery) => shouldHydrateDetail({
        needsDetails: true, elapsedMs, maxRuntimeMs: 42_000, hydratedThisQuery, url: job.url,
      }),
      hydrate: async (job) => {
        events.push(`hydrate:${job.url}`);
        elapsedMs = 70_000; // detail fetch hangs past budget + grace, then HTTP 500
        throw new Error("HTTP 500");
      },
      hydrationKey: (job) => job.url,
      onHydrationError: () => { events.push("hydration_failed"); },
    });
    // Every read card was cheap-processed before any hydration ran.
    expect(result.cheapProcessed).toBe(15);
    expect(events.slice(0, 15).every((e) => e.startsWith("cheap:"))).toBe(true);
    expect(rejected.buget_timp_expirat ?? 0).toBe(0);
    // The failing hydration consumed only its own slot; the rest are
    // skipped by the gate and completed on revisit, not rejected.
    expect(result.hydrationQueued).toBe(15);
    expect(result.hydrationAttempted).toBe(1);
    expect(result.hydrationFailed).toBe(1);
    expect(result.hydrationSkipped).toBe(14);
  });

  it("two-pass: a search ending past the grace still cheap-processes every fetched card", async () => {
    // 23-24 dec 2026 shape, now structural: Homezz/Publi24 cards
    // fetched late are no longer discarded on time budget at all —
    // pass 1 has no time gate, only hydration starts stay gated.
    for (const host of ["https://www.publi24.ro/anunturi/x", "https://homezz.ro/vanzare-apartamente/timisoara-tm/x-12345.html"]) {
      const cards = Array.from({ length: 15 }, (_, i) => ({ url: `${host}-${i}` }));
      let elapsedMs = 80_000; // search returned after budget + grace
      const cheap: string[] = [];
      const result = await runTwoPassCards<(typeof cards)[number], { url: string }>(cards, {
        processCheap: async (card, queueHydration) => {
          cheap.push(card.url);
          queueHydration({ url: card.url });
        },
        shouldHydrate: (job, hydratedThisQuery) => shouldHydrateDetail({
          needsDetails: true, elapsedMs, maxRuntimeMs: 42_000, hydratedThisQuery, url: job.url,
        }),
        hydrate: async () => { elapsedMs += 1_000; },
        hydrationKey: (job) => job.url,
      });
      expect(cheap).toHaveLength(15);
      expect(result.cheapProcessed).toBe(15);
      expect(result.hydrationAttempted).toBe(0);
      expect(result.hydrationSkipped).toBe(15);
    }
    // Inside the budget, pass 2 hydrates up to the per-query cap
    // (2 for imobiliare.ro) and skips the rest for the revisit.
    const cards = Array.from({ length: 15 }, (_, i) => ({
      url: `https://www.imobiliare.ro/oferta/apartament-${200000000 + i}`,
    }));
    let elapsedMs = 10_000;
    const hydratedUrls: string[] = [];
    const result = await runTwoPassCards<(typeof cards)[number], { url: string }>(cards, {
      processCheap: async (card, queueHydration) => { queueHydration({ url: card.url }); },
      shouldHydrate: (job, hydratedThisQuery) => shouldHydrateDetail({
        needsDetails: true, elapsedMs, maxRuntimeMs: 42_000, hydratedThisQuery, url: job.url,
      }),
      hydrate: async (job) => { elapsedMs += 5_000; hydratedUrls.push(job.url); },
      hydrationKey: (job) => job.url,
    });
    expect(result.cheapProcessed).toBe(15);
    expect(hydratedUrls).toEqual([cards[0].url, cards[1].url]);
    expect(result.hydrationSkipped).toBe(13);
  });

  it("known-listing identity ignores www/bare host and tracking params", () => {
    expect(existingUrlKey("https://www.imobiliare.ro/oferta/apartament-2-camere-123456789?utm_source=x"))
      .toBe(existingUrlKey("https://imobiliare.ro/oferta/apartament-2-camere-123456789"));
    expect(existingUrlKey("https://www.imobiliare.ro/oferta/apartament-2-camere-123456789/"))
      .toBe("https://imobiliare.ro/oferta/apartament-2-camere-123456789");
    expect(existingUrlKey(null)).toBe("");
  });
});

describe("imobiliare.ro unknown cards take capped slots (diagnostic 19 dec 2026 evening)", () => {
  it("cards from the second half of the page enter when the top half is known", () => {
    // Portal page: 30 cards, cap 15. Top half already in the database
    // (www host stored), second half unknown — the unknown half must
    // fill the batch instead of re-reading the known promoted cards.
    const page = Array.from({ length: 30 }, (_, i) => ({
      url: `https://imobiliare.ro/oferta/apartament-${100000000 + i}`,
    }));
    const known = new Set(page.slice(0, 15).map((c) =>
      existingUrlKey(c.url.replace("https://imobiliare.ro", "https://www.imobiliare.ro"))));
    const batch = prioritizeUnknownCards(page, known, 15);
    expect(batch).toHaveLength(15);
    expect(batch.map((c) => c.url)).toEqual(page.slice(15).map((c) => c.url));
  });

  it("known cards only fill free slots, order preserved, cap respected", () => {
    const page = Array.from({ length: 30 }, (_, i) => ({ url: `https://x.ro/a${i}` }));
    const known = new Set(page.slice(0, 25).map((c) => existingUrlKey(c.url)));
    const batch = prioritizeUnknownCards(page, known, 15);
    expect(batch.map((c) => c.url)).toEqual([
      ...page.slice(25).map((c) => c.url),
      ...page.slice(0, 10).map((c) => c.url),
    ]);
    expect(prioritizeUnknownCards(page, new Set(), 0)).toEqual([]);
    expect(prioritizeUnknownCards(page, new Set(), 15)).toHaveLength(15);
  });
});

describe("per-run selection keeps every portal (diagnostic 20 dec 2026)", () => {
  it("a two-keyword portal is not crowded out by sixty-keyword portals", () => {
    // Live shape on 20 Dec 2026: OLX 58 + imobiliare.ro 26 active
    // keywords partitioned ahead of the rest put Anuntul.ro (2 keywords)
    // at position 63, past the cap of 12 — no cron run reached it.
    const queries = [
      ...Array.from({ length: 58 }, (_, i) => ({ platform: "OLX", query: `olx${i}` })),
      ...Array.from({ length: 26 }, (_, i) => ({ platform: "imobiliare.ro", query: `imob${i}` })),
      ...Array.from({ length: 60 }, (_, i) => ({ platform: "Storia.ro", query: `storia${i}` })),
      { platform: "Anuntul.ro", query: "apartament vanzare timisoara anuntul" },
      { platform: "Anuntul.ro", query: "apartament inchiriere timisoara anuntul" },
      { platform: "Homezz.ro", query: "homezz0" },
    ];
    const selected = selectRunQueries(queries, 12);
    expect(selected).toHaveLength(12);
    // Slow proxy-bound portals still lead the first batch.
    expect(selected.slice(0, 2).map((q) => q.platform).sort())
      .toEqual(["OLX", "imobiliare.ro"]);
    // Every platform's first query is inside the cap.
    for (const platform of ["OLX", "imobiliare.ro", "Storia.ro", "Anuntul.ro", "Homezz.ro"]) {
      expect(selected.some((q) => q.platform === platform)).toBe(true);
    }
    expect(selected.filter((q) => q.platform === "Anuntul.ro")).toHaveLength(2);
  });

  it("round-robin depth order, cap and empty cases", () => {
    const queries = [
      { platform: "Publi24", query: "p0" }, { platform: "Publi24", query: "p1" },
      { platform: "Anuntul.ro", query: "a0" },
    ];
    expect(selectRunQueries(queries, 12).map((q) => q.query)).toEqual(["p0", "a0", "p1"]);
    expect(selectRunQueries(queries, 2).map((q) => q.query)).toEqual(["p0", "a0"]);
    expect(selectRunQueries(queries, 0)).toEqual([]);
    expect(selectRunQueries([], 12)).toEqual([]);
  });
});

describe("execution reaches every portal (diagnostic 21 dec 2026)", () => {
  it("slow first batch eating the budget no longer starves fast portals", () => {
    // Live shape on 21 Dec 2026: 06:00 and 12:00 runs reported only
    // imobiliare.ro + OLX — the 2-wide first batch was exactly the two
    // slow proxy portals and alone exceeded the 42 s soft budget, so
    // Anuntul.ro (selected, third morning of zero) never executed.
    const queries = [
      { platform: "imobiliare.ro", query: "imob0" },
      { platform: "OLX", query: "olx0" },
      { platform: "Anuntul.ro", query: "anuntul0" },
      { platform: "Publi24", query: "publi0" },
      { platform: "Homezz.ro", query: "homezz0" },
      { platform: "Storia.ro", query: "storia0" },
      { platform: "Anuntul.ro", query: "anuntul1" },
      { platform: "OLX", query: "olx1" },
    ];
    // Six-wide: the first query of every active portal starts in the
    // first batch, in parallel (24 dec 2026: four-wide left Homezz
    // and Anuntul.ro to a second batch that never started).
    expect(COLLECTOR_BATCH_SIZE).toBe(6);
    const started = new Set<string>();
    const executed: string[] = [];
    // Batch 1 starts inside the budget and takes 69 s (24 dec 06:00).
    let elapsedMs = 0;
    for (let i = 0; i < queries.length; i += COLLECTOR_BATCH_SIZE) {
      const batch = queriesToStart({
        elapsedMs, maxRuntimeMs: 42_000,
        batch: queries.slice(i, i + COLLECTOR_BATCH_SIZE),
        startedPlatforms: started,
      });
      if (batch.length === 0) break;
      for (const q of batch) { started.add(q.platform); executed.push(q.query); }
      elapsedMs = 69_000;
    }
    // Every platform's first query executes in the first batch.
    expect(executed.slice(0, 6).sort())
      .toEqual(["anuntul0", "homezz0", "imob0", "olx0", "publi0", "storia0"]);
    // Second-depth queries past the budget defer to the next run.
    expect(executed).not.toContain("anuntul1");
    expect(executed).not.toContain("olx1");
  });

  it("first query of an unstarted platform always starts, second-depth defers", () => {
    const batch = [{ platform: "Anuntul.ro", query: "a0" }];
    const none = new Set<string>();
    expect(queriesToStart({ elapsedMs: 10_000, maxRuntimeMs: 42_000, batch, startedPlatforms: none })).toEqual(batch);
    expect(queriesToStart({ elapsedMs: 71_000, maxRuntimeMs: 42_000, batch, startedPlatforms: none })).toEqual(batch);
    // No expiry on the per-platform guarantee (bounded by one query
    // per platform); the old 30 s ceiling dropped portals entirely.
    expect(queriesToStart({ elapsedMs: 73_000, maxRuntimeMs: 42_000, batch, startedPlatforms: none })).toEqual(batch);
    expect(queriesToStart({
      elapsedMs: 50_000, maxRuntimeMs: 42_000, batch,
      startedPlatforms: new Set(["Anuntul.ro"]),
    })).toEqual([]);
  });
});

describe("Anuntul.ro secondary anomalies (diagnostic 23 dec 2026)", () => {
  it("both transactions are read every run, in one deduped query", () => {
    // Live pool 23 dec 2026: 19 sale + 15 rent cards. One transaction
    // per keyword plus second-depth deferral made them alternate.
    expect(anuntulSearchUrls()).toEqual([
      "https://www.anuntul.ro/anunturi-imobiliare-vanzari/toate/judetul-timis/timisoara",
      "https://www.anuntul.ro/anunturi-imobiliare-inchirieri/toate/judetul-timis/timisoara",
      "https://www.anuntul.ro/anunturi-imobiliare-vanzari/toate/judetul-timis/timisoara?page=2",
      "https://www.anuntul.ro/anunturi-imobiliare-inchirieri/toate/judetul-timis/timisoara?page=2",
      "https://www.anuntul.ro/anunturi-imobiliare-vanzari/toate/judetul-timis",
      "https://www.anuntul.ro/anunturi-imobiliare-inchirieri/toate/judetul-timis",
    ]);
    const queries = [
      { platform: "Anuntul.ro", query: "apartament vanzare timisoara proprietar" },
      { platform: "Anuntul.ro", query: "apartament inchiriere timisoara proprietar" },
      { platform: "Homezz.ro", query: "apartament vanzare timisoara proprietar" },
    ];
    // One Anuntul.ro query survives (it reads both pages); the freed
    // slot goes to other portals. Anunturi-Imobiliare stays separate.
    expect(dedupeDirectIntentQueries(queries).map((q) => q.platform))
      .toEqual(["Anuntul.ro", "Homezz.ro"]);
    expect(directIntentKey("Anuntul.ro", "casa inchiriere timisoara")).toBe("anuntul|both");
    expect(directIntentKey("Anunturi-Imobiliare.ro", "apartament vanzare timisoara")).toBeNull();
  });

  it("a 1-card parse of a 15-19 card page is a partial read, retried once", () => {
    // 20 dec 22:00, 22 dec 12:00 and 22:00 parsed exactly 1 card
    // with no fetch error.
    expect(shouldRetryAnuntulRead(0)).toBe(true);
    expect(shouldRetryAnuntulRead(1)).toBe(true);
    expect(shouldRetryAnuntulRead(4)).toBe(true);
    expect(shouldRetryAnuntulRead(5)).toBe(false);
    expect(shouldRetryAnuntulRead(15)).toBe(false);
    expect(shouldRetryAnuntulRead(19)).toBe(false);
  });

  it("merge interleaves sale/rent, unknowns first, knowns still refresh", () => {
    const sale = Array.from({ length: 19 }, (_, i) => ({ url: `https://www.anuntul.ro/anunt-vanzare-apartament-${i}` }));
    const rent = Array.from({ length: 15 }, (_, i) => ({ url: `https://www.anuntul.ro/anunt-inchiriere-apartament-${i}` }));
    // All known: cap 15 must not be sale-only, rent knowns refresh too.
    const allKnown = new Set([...sale, ...rent].map((c) => existingUrlKey(c.url)));
    const mergedKnown = mergeAnuntulCards(sale, rent, allKnown, 15);
    expect(mergedKnown).toHaveLength(15);
    expect(mergedKnown.filter((c) => c.url.includes("inchiriere"))).toHaveLength(7);
    expect(mergedKnown.filter((c) => c.url.includes("vanzare"))).toHaveLength(8);
    // One new rent card at the bottom enters first, ahead of knowns.
    const knownButOne = new Set(allKnown);
    knownButOne.delete(existingUrlKey(rent[14].url));
    const merged = mergeAnuntulCards(sale, rent, knownButOne, 15);
    expect(merged[0].url).toBe(rent[14].url);
    // Overlap between pages is deduped; cap and empty cases hold.
    expect(mergeAnuntulCards(sale, sale.slice(0, 5), new Set(), 15)).toHaveLength(15);
    expect(new Set(mergeAnuntulCards(sale, sale, new Set(), 30).map((c) => c.url)).size).toBe(19);
    expect(mergeAnuntulCards(sale, rent, new Set(), 0)).toEqual([]);
  });

  it("two-pass: one cheap failure stops no other card, one listing hydrates at most once", async () => {
    // Known ownerReview duplicates (23 dec 2026) refresh cheaply in
    // pass 1 like every fetched card; a card that throws is counted
    // on its own reason and the rest of the page still processes.
    const cards = [
      { url: "https://www.anuntul.ro/anunt-inchiriere-apartament-1" },
      { url: "https://www.anuntul.ro/anunt-inchiriere-apartament-2" },
      { url: "https://www.anuntul.ro/anunt-inchiriere-apartament-1" },
      { url: "https://www.anuntul.ro/anunt-inchiriere-apartament-3" },
    ];
    const cheap: string[] = [];
    const cheapErrors: string[] = [];
    const hydratedUrls: string[] = [];
    const result = await runTwoPassCards<(typeof cards)[number], { url: string }>(cards, {
      processCheap: async (card, queueHydration) => {
        if (card.url.endsWith("-2")) throw new Error("db write failed");
        cheap.push(card.url);
        queueHydration({ url: card.url });
      },
      shouldHydrate: () => true,
      hydrate: async (job) => { hydratedUrls.push(job.url); },
      hydrationKey: (job) => job.url,
      onCheapError: (card) => { cheapErrors.push(card.url); },
    });
    expect(cheap).toEqual([cards[0].url, cards[2].url, cards[3].url]);
    expect(cheapErrors).toEqual([cards[1].url]);
    expect(result.cheapProcessed).toBe(3);
    expect(result.cheapFailed).toBe(1);
    // The same listing sighted twice queues one hydration job.
    expect(result.hydrationQueued).toBe(2);
    expect(hydratedUrls).toEqual([cards[0].url, cards[3].url]);
  });
});

describe("auction category exclusion (29 dec 2026)", () => {
  it("rejects the real imobiliare.ro auctions category page", () => {
    expect(isAuctionCategoryPage(
      "https://www.imobiliare.ro/licitatii/judetul-timis",
      "Executări silite în Județul Timiș",
    )).toBe(true);
    // Even a numeric-id slug under /licitatii/ is a category entry.
    expect(isAuctionCategoryPage(
      "https://www.imobiliare.ro/licitatii/apartament-timisoara-123456789",
      "Apartament Timișoara",
    )).toBe(true);
    expect(isAuctionCategoryPage("https://www.storia.ro/ro/licitatii/timis", "")).toBe(true);
  });

  it("rejects generic category titles on unknown URL shapes", () => {
    expect(isAuctionCategoryPage("https://example.ro/pagina", "Executări silite în Județul Timiș")).toBe(true);
    expect(isAuctionCategoryPage("https://example.ro/pagina", "Licitații imobiliare Timișoara")).toBe(true);
  });

  it("keeps real individual offers, including enforcement mentions", () => {
    expect(isAuctionCategoryPage(
      "https://imobiliare.ro/oferta/apartament-de-vanzare-timisoara-central-mobilat-2-camere-276332366",
      "Apartament de vânzare Timișoara Central mobilat 2 camere",
    )).toBe(false);
    expect(isAuctionCategoryPage(
      "https://www.olx.ro/d/oferta/apartament-2-camere-executare-silita-IDabc123.html",
      "Apartament 2 camere, executare silită, preț redus",
    )).toBe(false);
    expect(isAuctionCategoryPage("", "")).toBe(false);
  });
});
