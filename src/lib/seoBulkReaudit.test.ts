import { describe, it, expect } from "vitest";
import { lowScoreTargets, filterTrackedUrls, latestTrackedAudits, runAuditBatch, type BatchAuditResult } from "./seoBulkReaudit";

const urls = ["https://realtrust.ro/", "https://realtrust.ro/blog", "https://realtrust.ro/preturi", "https://realtrust.ro/nou"];
const scores = new Map([["/", 100], ["/blog", 45], ["/preturi", 69]]);

describe("re-audit pagini cu scor mic", () => {
  it("selectează doar paginile sub 70, cele mai slabe primele", () => {
    expect(lowScoreTargets(urls, scores)).toEqual(["https://realtrust.ro/blog", "https://realtrust.ro/preturi"]);
  });
  it("scorul 70 nu este considerat slab", () => {
    expect(lowScoreTargets(["https://realtrust.ro/x"], new Map([["/x", 70]]))).toEqual([]);
  });
  it("filtrul «toate» păstrează toate paginile", () => {
    expect(filterTrackedUrls(urls, scores, "all")).toHaveLength(4);
  });
});

describe("latest tracked scores", () => {
  const audit = (url: string, score: number | null, date: string, language = "ro") => ({ url, overall_score: score, created_at: date, language });
  it("uses 100 and 99 from the newest audits, even AI fallback, instead of 41 and 33", () => {
    const rows = [audit(urls[0], 41, "2026-11-27"), audit("https://realtrust.ro/analiza-roi-apartament", 33, "2026-11-27"),
      { ...audit("https://www.realtrust.ro/", 100, "2026-11-28"), ai_fallback: true },
      { ...audit("https://www.realtrust.ro/analiza-roi-apartament/", 99, "2026-11-28"), ai_fallback: true }];
    const latest = latestTrackedAudits(rows, [urls[0], "https://realtrust.ro/analiza-roi-apartament"], "ro");
    expect(latest.get("/")?.overall_score).toBe(100);
    expect(latest.get("/analiza-roi-apartament")?.overall_score).toBe(99);
    expect(Math.round(Array.from(latest.values()).reduce((sum, row) => sum + (row.overall_score ?? 0), 0) / latest.size)).toBe(100);
  });
  it("keeps RO and EN distinct and excludes untracked aliases", () => {
    const rows = [audit(urls[0], 95, "2026-11-28"), audit(urls[0] + "?lang=en", 50, "2026-11-29", "en"), audit("https://realtrust.ro/oaspeti", 40, "2026-11-29")];
    expect(latestTrackedAudits(rows, urls, "ro").get("/")?.overall_score).toBe(95);
    expect(latestTrackedAudits(rows, urls, "en").get("/")?.overall_score).toBe(50);
    expect(latestTrackedAudits(rows, urls, "ro").has("/oaspeti")).toBe(false);
  });
  it("ignores invalid scores and foreign hosts, but accepts a score of zero", () => {
    const rows = [audit(urls[0], 0, "2026-11-28"), audit(urls[0], null, "2026-11-29"), audit(urls[0], NaN, "2026-11-29"), audit(urls[0], 101, "2026-11-29"), audit("https://example.com/", 100, "2026-11-30")];
    expect(latestTrackedAudits(rows, urls, "ro").get("/")?.overall_score).toBe(0);
  });
});

describe("batch execution", () => {
  it("does not count missing scores as success, continues after failures and preserves original scores", async () => {
    const progress: BatchAuditResult[] = [];
    const targets = urls.slice(0, 3);
    const results = await runAuditBatch(targets, scores, async (url) => {
      if (url === targets[0]) return null;
      if (url === targets[1]) throw new Error("Network failure");
      return 99;
    }, { shouldStop: () => false, onStart: () => {}, onResult: (r) => progress.push(r), wait: async () => {} });
    expect(results.map((r) => r.score)).toEqual([null, null, 99]);
    expect(results.filter((r) => r.error)).toHaveLength(2);
    expect(results[2].before).toBe(69);
    expect(progress).toHaveLength(3);
  });
  it("stops between pages without starting another request", async () => {
    let stop = false;
    const started: string[] = [];
    const results = await runAuditBatch(urls, scores, async () => { stop = true; return 100; }, {
      shouldStop: () => stop, onStart: (url) => started.push(url), onResult: () => {}, wait: async () => {},
    });
    expect(started).toEqual([urls[0]]);
    expect(results).toHaveLength(1);
  });
});
