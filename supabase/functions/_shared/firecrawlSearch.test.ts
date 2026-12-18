import { describe, expect, it } from "vitest";
import { buildFirecrawlSearchBody, extractFirecrawlSearchResults, FIRECRAWL_SEARCH_URL, isRetiredFirecrawlEndpoint } from "./firecrawlSearch";

describe("firecrawlSearch", () => {
  it("calls the v2 search endpoint, not the retired v1", () => {
    expect(FIRECRAWL_SEARCH_URL).toBe("https://api.firecrawl.dev/v2/search");
    expect(buildFirecrawlSearchBody("apartament", 5)).not.toHaveProperty("lang");
  });

  it("reads v2 results grouped under data.web", () => {
    const out = extractFirecrawlSearchResults({ success: true, data: { web: [{ url: "https://www.imobiliare.ro/a", title: "A", description: "proprietar" }] } });
    expect(out).toEqual([{ url: "https://www.imobiliare.ro/a", title: "A", description: "proprietar", markdown: "proprietar" }]);
  });

  it("still reads a flat data list and ignores items without url", () => {
    expect(extractFirecrawlSearchResults({ data: [{ url: "https://x.ro", markdown: "m" }, { title: "no url" }] })).toHaveLength(1);
    expect(extractFirecrawlSearchResults({ success: false })).toEqual([]);
  });

  it("treats removed endpoints as a reason to use the backup search", () => {
    expect(isRetiredFirecrawlEndpoint(410)).toBe(true);
    expect(isRetiredFirecrawlEndpoint(404)).toBe(true);
    expect(isRetiredFirecrawlEndpoint(400)).toBe(false);
  });
});
