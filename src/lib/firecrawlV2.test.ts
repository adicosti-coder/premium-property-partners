import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FIRECRAWL_SCRAPE_URL,
  FIRECRAWL_SEARCH_URL,
  firecrawlScrapeBody,
  firecrawlSearchBody,
  isFirecrawlInfraFailure,
  parseFirecrawlLinks,
  parseFirecrawlSearchResults,
} from "../../supabase/functions/_shared/firecrawlV2";

describe("Firecrawl v2 migration", () => {
  it("search and scrape URLs are v2", () => {
    expect(FIRECRAWL_SEARCH_URL).toBe("https://api.firecrawl.dev/v2/search");
    expect(FIRECRAWL_SCRAPE_URL).toBe("https://api.firecrawl.dev/v2/scrape");
  });

  it("search body uses country RO and no lang", () => {
    const body = firecrawlSearchBody("apartament Timisoara", 15, { scrapeMarkdown: true });
    expect(body).toEqual({
      query: "apartament Timisoara",
      limit: 15,
      country: "RO",
      sources: [{ type: "web" }],
      scrapeOptions: { formats: ["markdown"] },
    });
    expect(body).not.toHaveProperty("lang");
  });

  it("parses v2 data.web results", () => {
    const results = parseFirecrawlSearchResults({
      success: true,
      data: {
        web: [
          { url: "https://www.imobiliare.ro/oferta/1", title: "Ap 2 camere", description: "desc", markdown: "md" },
          { title: "fara url" },
        ],
      },
    });
    expect(results).toEqual([
      { url: "https://www.imobiliare.ro/oferta/1", title: "Ap 2 camere", description: "desc", markdown: "md" },
    ]);
  });

  it("tolerates the legacy data array and empty shapes", () => {
    expect(parseFirecrawlSearchResults({ data: [{ url: "https://x.ro/1" }] })).toHaveLength(1);
    expect(parseFirecrawlSearchResults({ data: { web: [] } })).toEqual([]);
    expect(parseFirecrawlSearchResults(null)).toEqual([]);
    expect(parseFirecrawlSearchResults({ success: false, error: "gone" })).toEqual([]);
  });

  it("scrape body maps json format + prompt to the v2 object format", () => {
    expect(firecrawlScrapeBody("https://x.ro", ["markdown", "json"], { jsonPrompt: "Extract", waitFor: 5000 }))
      .toEqual({
        url: "https://x.ro",
        formats: ["markdown", { type: "json", prompt: "Extract" }],
        waitFor: 5000,
      });
    expect(firecrawlScrapeBody("https://x.ro", ["markdown", "html", "links"], { waitFor: 2000, onlyMainContent: false, timeout: 18000 }))
      .toEqual({
        url: "https://x.ro",
        formats: ["markdown", "html", "links"],
        waitFor: 2000,
        onlyMainContent: false,
        timeout: 18000,
      });
  });

  it("parses v2 link objects and directScrape link strings", () => {
    expect(parseFirecrawlLinks({ data: { links: [{ url: "https://x.ro/a.jpg", title: "a" }, "https://x.ro/b.jpg", { title: "no" }] } }))
      .toEqual(["https://x.ro/a.jpg", "https://x.ro/b.jpg"]);
    expect(parseFirecrawlLinks({ data: {} })).toEqual([]);
    expect(parseFirecrawlLinks(null)).toEqual([]);
  });

  it("410 is an infrastructure failure, other statuses are not", () => {
    expect(isFirecrawlInfraFailure(410)).toBe(true);
    expect(isFirecrawlInfraFailure(400)).toBe(false);
    expect(isFirecrawlInfraFailure(402)).toBe(false);
    expect(isFirecrawlInfraFailure(undefined)).toBe(false);
  });

  it("no edge function calls the retired v1 endpoints", () => {
    const retired = ["api.firecrawl.dev", "v1"].join("/");
    const root = join(process.cwd(), "supabase", "functions");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name.endsWith(".ts") && readFileSync(path, "utf8").includes(retired)) {
          offenders.push(path.slice(root.length + 1));
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
