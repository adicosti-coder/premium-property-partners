// Diagnostic 30 dec 2026: Firecrawl stealth ↔ imobiliare.ro HTTP 500
// persistent pe căutări, 5 rulări, 0 carduri, niciun incident (alerta
// exista doar pentru 402). Varianta de rezervă: un singur retry alternativ
// cu proxy basic, waitFor 0, formats links; incident automat la eșec
// furnizor cu 0 carduri.

export const FIRECRAWL_FALLBACK_STATUSES = [500, 502, 503, 504];

export function shouldUseBasicFallback(status: number): boolean {
  return FIRECRAWL_FALLBACK_STATUSES.includes(status);
}

export function buildFirecrawlScrapeBody(
  url: string,
  opts: { raw?: boolean; variant: 'stealth' | 'basic'; maxAge: number },
): Record<string, unknown> {
  if (opts.variant === 'basic') {
    return {
      url,
      formats: ['links'],
      onlyMainContent: false,
      proxy: 'basic',
      blockAds: true,
      waitFor: 0,
      maxAge: 0,
      location: { country: 'RO', languages: ['ro-RO'] },
    };
  }
  return {
    url,
    formats: opts.raw ? ['rawHtml'] : ['html', 'links'],
    onlyMainContent: false,
    proxy: 'stealth',
    blockAds: true,
    waitFor: opts.raw ? 0 : 1500,
    maxAge: opts.maxAge,
    location: { country: 'RO', languages: ['ro-RO'] },
  };
}

/** Eșec de furnizor (5xx sau timeout) cu zero carduri = incident, nu tăcere. */
export function isZeroCardProviderFailure(rep: { cards?: number; last_error?: string | null }): boolean {
  if ((rep.cards ?? 0) > 0) return false;
  const err = rep.last_error ?? '';
  return /HTTP 5\d\d/.test(err) || /timeout/i.test(err);
}

export function truncateFirecrawlBody(body: string, max = 500): string {
  return body.slice(0, max);
}
