import { describe, expect, it } from 'vitest';
import { apifyActorTimeoutSeconds, isApifyAuthFailure, isUsableApifyHtml, shouldAttemptApify } from '../../supabase/functions/scrape-prospects/apifyPolicy';
import { createRunState } from '../../supabase/functions/scrape-prospects/runScope';
describe('OLX Apify authentication and bounded calls', () => {
  it('stops immediately on 401/403 but does not mislabel other errors as authentication failures', () => {
    expect(isApifyAuthFailure(401)).toBe(true);
    expect(isApifyAuthFailure(403)).toBe(true);
    expect(isApifyAuthFailure(429)).toBe(false);
    expect(isApifyAuthFailure(500)).toBe(false);
  });
  it('allows OLX and imobiliare.ro, the two known blocked hosts', () => {
    const state = createRunState().apify;
    expect(shouldAttemptApify('https://www.olx.ro/api/v1/offers/', state, false)).toBe(true);
    // 20 Dec 2026: imobiliare.ro had Firecrawl stealth as its only route,
    // so the internal daily cap meant 0 cards although Apify worked.
    expect(shouldAttemptApify('https://www.imobiliare.ro/vanzare-apartamente/judetul-timis/timisoara?tip_proprietar=persoana-fizica', state, false)).toBe(true);
    expect(shouldAttemptApify('https://imobiliare.ro/oferta/apartament-2-camere-123456789', state, false)).toBe(true);
    expect(shouldAttemptApify('https://olx.ro.attacker.example/', state, false)).toBe(false);
    expect(shouldAttemptApify('https://imobiliare.ro.attacker.example/', state, false)).toBe(false);
    expect(shouldAttemptApify('https://www.publi24.ro/anunturi/', state, false)).toBe(false);
  });
  it('the OLX source pause does not block imobiliare.ro', () => {
    const state = createRunState().apify;
    expect(shouldAttemptApify('https://www.olx.ro/api/v1/offers/', state, true)).toBe(false);
    expect(shouldAttemptApify('https://www.imobiliare.ro/vanzare-apartamente/timisoara', state, true)).toBe(true);
  });
  it('imobiliare.ro Apify calls are bounded well inside the run budget', () => {
    expect(apifyActorTimeoutSeconds('https://www.imobiliare.ro/vanzare-apartamente/timisoara')).toBe(25);
    expect(apifyActorTimeoutSeconds('https://www.olx.ro/api/v1/offers/')).toBe(90);
  });
  it('a Cloudflare challenge page is not usable imobiliare.ro content', () => {
    const search = 'https://www.imobiliare.ro/vanzare-apartamente/judetul-timis/timisoara?tip_proprietar=persoana-fizica';
    expect(isUsableApifyHtml(search, '<html><a href="/oferta/apartament-2-camere-123456789">x</a></html>')).toBe(true);
    expect(isUsableApifyHtml(search, '<html><title>Just a moment...</title>cf-challenge</html>')).toBe(false);
    expect(isUsableApifyHtml(search, '<html>Access Denied</html>')).toBe(false);
    expect(isUsableApifyHtml(search, '<html>fara anunturi</html>')).toBe(false);
    expect(isUsableApifyHtml(search, '')).toBe(false);
    const detail = 'https://www.imobiliare.ro/oferta/apartament-2-camere-123456789';
    expect(isUsableApifyHtml(detail, 'x'.repeat(3000))).toBe(true);
    expect(isUsableApifyHtml(detail, '<title>Just a moment...</title>')).toBe(false);
    // OLX keeps its previous behaviour, JSON feed included.
    expect(isUsableApifyHtml('https://www.olx.ro/api/v1/offers/', '{"data":[]}')).toBe(true);
  });
  it('never calls again after an auth failure, a source pause or the per-run limit', () => {
    const state = createRunState().apify;
    const url = 'https://www.olx.ro/api/v1/offers/';
    expect(shouldAttemptApify(url, { ...state, stopped: true }, false)).toBe(false);
    expect(shouldAttemptApify(url, state, true)).toBe(false);
    expect(shouldAttemptApify(url, { ...state, attempts: state.maxCalls }, false)).toBe(false);
  });
});
