import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FIRECRAWL_SCRAPE_URL,
  firecrawlScrapeBody,
  parseFirecrawlLinks,
} from "../../supabase/functions/_shared/firecrawlV2";
import {
  FIRECRAWL_SEARCH_URL,
  buildFirecrawlSearchBody,
  extractFirecrawlSearchResults,
  isRetiredFirecrawlEndpoint,
} from "../../supabase/functions/_shared/firecrawlSearch";

describe("Firecrawl v2 migration", () => {
  it("search and scrape URLs are v2", () => {
    expect(FIRECRAWL_SEARCH_URL).toBe("https://api.firecrawl.dev/v2/search");
    expect(FIRECRAWL_SCRAPE_URL).toBe("https://api.firecrawl.dev/v2/scrape");
  });

  it("search body uses country RO and no lang", () => {
    const body = buildFirecrawlSearchBody("apartament Timisoara", 15, true);
    expect(body.country).toBe("RO");
    expect(body).not.toHaveProperty("lang");
    expect(body.scrapeOptions).toEqual({ formats: ["markdown"] });
  });

  it("parses v2 data.web results", () => {
    const results = extractFirecrawlSearchResults({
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
    expect(extractFirecrawlSearchResults({ data: { web: [] } })).toEqual([]);
    expect(extractFirecrawlSearchResults(null)).toEqual([]);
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

  it("410 is a retired endpoint, other statuses are not", () => {
    expect(isRetiredFirecrawlEndpoint(410)).toBe(true);
    expect(isRetiredFirecrawlEndpoint(400)).toBe(false);
    expect(isRetiredFirecrawlEndpoint(402)).toBe(false);
    expect(isRetiredFirecrawlEndpoint(undefined)).toBe(false);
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
