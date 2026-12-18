// Căutarea Firecrawl folosește doar /v2/search (/v1/search a fost retras: 410 ENDPOINT_REMOVED).
// v2 grupează rezultatele pe surse (`data.web`); păstrăm și forma veche (`data` listă) ca rezervă.
export const FIRECRAWL_SEARCH_URL = "https://api.firecrawl.dev/v2/search";

export interface FirecrawlSearchItem { url: string; title?: string; description?: string; markdown?: string }

/** Corpul cererii v2 (fără `lang`, care nu mai există în v2). */
export function buildFirecrawlSearchBody(query: string, limit: number, withMarkdown = false): Record<string, unknown> {
  const body: Record<string, unknown> = { query, limit, country: "RO", sources: ["web"] };
  if (withMarkdown) body.scrapeOptions = { formats: ["markdown"] };
  return body;
}

// deno-lint-ignore no-explicit-any
export function extractFirecrawlSearchResults(json: any): FirecrawlSearchItem[] {
  const data = json?.data;
  const list = Array.isArray(data) ? data : Array.isArray(data?.web) ? data.web : [];
  return list
    .filter((it: unknown): it is FirecrawlSearchItem => !!it && typeof (it as FirecrawlSearchItem).url === "string")
    .map((it: FirecrawlSearchItem) => ({ url: it.url, title: it.title, description: it.description, markdown: it.markdown ?? it.description }));
}

/** 404/410 = adresă de API retrasă: nu are sens reîncercarea, dar căutarea de rezervă da. */
export const isRetiredFirecrawlEndpoint = (status: number | undefined) => status === 404 || status === 410;
