import { describe, expect, it } from 'vitest';
import {
  buildFirecrawlScrapeBody,
  isZeroCardProviderFailure,
  shouldUseBasicFallback,
  truncateFirecrawlBody,
} from '../../supabase/functions/scrape-prospects/firecrawlFallbackPolicy';

describe('firecrawl fallback imobiliare.ro (diagnostic 30 dec)', () => {
  it('fallback basic doar la 5xx de furnizor', () => {
    expect(shouldUseBasicFallback(500)).toBe(true);
    expect(shouldUseBasicFallback(503)).toBe(true);
    expect(shouldUseBasicFallback(402)).toBe(false);
    expect(shouldUseBasicFallback(403)).toBe(false);
    expect(shouldUseBasicFallback(200)).toBe(false);
  });

  it('corpul basic: proxy basic, waitFor 0, formats links, fără cache', () => {
    const body = buildFirecrawlScrapeBody('https://www.imobiliare.ro/x', { variant: 'basic', maxAge: 900000 });
    expect(body.proxy).toBe('basic');
    expect(body.waitFor).toBe(0);
    expect(body.formats).toEqual(['links']);
    expect(body.maxAge).toBe(0);
  });

  it('corpul stealth rămâne neschimbat', () => {
    const body = buildFirecrawlScrapeBody('https://www.imobiliare.ro/x', { variant: 'stealth', maxAge: 900000 });
    expect(body.proxy).toBe('stealth');
    expect(body.waitFor).toBe(1500);
    expect(body.formats).toEqual(['html', 'links']);
  });

  it('incident la 500/timeout cu 0 carduri, nu la carduri citite', () => {
    expect(isZeroCardProviderFailure({ cards: 0, last_error: 'imobiliare.ro: Firecrawl HTTP 500' })).toBe(true);
    expect(isZeroCardProviderFailure({ cards: 0, last_error: 'Timeout' })).toBe(true);
    expect(isZeroCardProviderFailure({ cards: 15, last_error: 'Firecrawl HTTP 500' })).toBe(false);
    expect(isZeroCardProviderFailure({ cards: 0, last_error: 'HTTP 402' })).toBe(false);
    expect(isZeroCardProviderFailure({ cards: 0, last_error: null })).toBe(false);
  });

  it('logul corpului e trunchiat', () => {
    expect(truncateFirecrawlBody('x'.repeat(900)).length).toBe(500);
  });
});
