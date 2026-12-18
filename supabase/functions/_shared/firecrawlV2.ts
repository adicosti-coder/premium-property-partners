// Firecrawl v2 scrape only (Adrian, 18 Dec 2026): the v1 scrape endpoint was
// retired on 17 Dec 2026 and answers HTTP 410. Search lives in
// `_shared/firecrawlSearch.ts`; scrape calls go through these builders/parsers
// so the v2 shapes stay in one tested place:
// - JSON extraction: `{ type: "json", prompt }` inside `formats`
//   (v1: `"json"` format + separate `jsonOptions`), read from `data.json`
// - links: objects `{ url, title, description }` (v1: plain strings)
export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";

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
