// Firecrawl v2 only (Adrian, 18 Dec 2026): the v1 scrape/search endpoints were
// retired on 17 Dec 2026 and answer HTTP 410. Every Firecrawl call goes through
// these builders/parsers so the v2 shapes live in one tested place:
// - search: country "RO", no `lang`, results under `data.web` (v1: `data` array)
// - scrape JSON extraction: `{ type: "json", prompt }` inside `formats`
//   (v1: `"json"` format + separate `jsonOptions`), read from `data.json`
// - scrape links: objects `{ url, title, description }` (v1: plain strings)
// A 410 is an infrastructure failure (retired endpoint), never a keyword with
// zero results: callers fall back and must not count it against the keyword.
export const FIRECRAWL_SEARCH_URL = "https://api.firecrawl.dev/v2/search";
export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";

export interface FirecrawlSearchResult {
  url: string;
  title?: string;
  description?: string;
  markdown?: string;
}

export function firecrawlSearchBody(
  query: string,
  limit: number,
  opts: { scrapeMarkdown?: boolean } = {},
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    query,
    limit,
    country: "RO",
    sources: [{ type: "web" }],
  };
  if (opts.scrapeMarkdown) {
    body.scrapeOptions = { formats: ["markdown"] };
  }
  return body;
}

/** Parses a v2 search response (`data.web`); tolerates the legacy `data` array. */
export function parseFirecrawlSearchResults(json: unknown): FirecrawlSearchResult[] {
  const data = (json as { data?: unknown })?.data;
  const web = Array.isArray(data)
    ? data
    : (data as { web?: unknown })?.web;
  if (!Array.isArray(web)) return [];
  const out: FirecrawlSearchResult[] = [];
  for (const item of web) {
    const r = item as Record<string, unknown>;
    const url = typeof r?.url === "string" ? r.url : "";
    if (!url) continue;
    out.push({
      url,
      title: typeof r.title === "string" ? r.title : undefined,
      description: typeof r.description === "string" ? r.description : undefined,
      markdown: typeof r.markdown === "string" ? r.markdown : undefined,
    });
  }
  return out;
}

export type FirecrawlFormat = string | { type: string; prompt?: string; schema?: unknown };

/**
 * Builds a v2 scrape body. A legacy `"json"` format plus `jsonPrompt` becomes
 * the v2 object format `{ type: "json", prompt }`; other formats pass through.
 */
export function firecrawlScrapeBody(
  url: string,
  formats: FirecrawlFormat[],
  opts: { jsonPrompt?: string; waitFor?: number; onlyMainContent?: boolean; timeout?: number } = {},
): Record<string, unknown> {
  const mapped = formats.map((f) =>
    f === "json" ? { type: "json", ...(opts.jsonPrompt ? { prompt: opts.jsonPrompt } : {}) } : f
  );
  const body: Record<string, unknown> = { url, formats: mapped };
  if (opts.waitFor != null) body.waitFor = opts.waitFor;
  if (opts.onlyMainContent != null) body.onlyMainContent = opts.onlyMainContent;
  if (opts.timeout != null) body.timeout = opts.timeout;
  return body;
}

/** v2 `data.links` are objects; directScrape returns strings. Normalise both. */
export function parseFirecrawlLinks(data: unknown): string[] {
  const links = (data as { data?: { links?: unknown } })?.data?.links;
  if (!Array.isArray(links)) return [];
  const out: string[] = [];
  for (const link of links) {
    if (typeof link === "string" && link) out.push(link);
    else if (link && typeof (link as { url?: unknown }).url === "string") {
      out.push((link as { url: string }).url);
    }
  }
  return out;
}

/** 410 = retired endpoint: infrastructure failure, not a zero-result keyword. */
export const isFirecrawlInfraFailure = (status: number | undefined): boolean => status === 410;
