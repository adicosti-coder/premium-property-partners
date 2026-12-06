import { assertSafePublicUrl, isOwnSiteUrl } from "./ssrfGuard.ts";

export interface CompetitorFetchDependencies {
  validate?: (url: string) => Promise<URL>;
  directFetch?: typeof fetch;
  proxyHtml: (url: string) => Promise<string | null>;
}

/** External pages go through the managed proxy; only our own hosts use fetch. */
export async function competitorFallbackHtml(raw: string, dependencies: CompetitorFetchDependencies): Promise<string> {
  const url = (await (dependencies.validate ?? assertSafePublicUrl)(raw)).toString();
  if (!isOwnSiteUrl(url)) {
    const html = await dependencies.proxyHtml(url);
    if (!html) throw new Error("Competitor reader unavailable");
    return html.slice(0, 2_000_000);
  }
  const response = await (dependencies.directFetch ?? fetch)(url, {
    headers: { "User-Agent": "Mozilla/5.0 RealTrustBot" },
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Page unavailable");
  return (await response.text()).slice(0, 2_000_000);
}