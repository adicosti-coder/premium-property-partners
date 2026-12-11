import { describe, expect, it } from 'vitest';
import { isApifyAuthFailure, shouldAttemptApify } from '../../supabase/functions/scrape-prospects/apifyPolicy';
import { createRunState } from '../../supabase/functions/scrape-prospects/runScope';
describe('OLX Apify authentication and bounded calls', () => {
  it('stops immediately on 401/403 but does not mislabel other errors as authentication failures', () => {
    expect(isApifyAuthFailure(401)).toBe(true);
    expect(isApifyAuthFailure(403)).toBe(true);
    expect(isApifyAuthFailure(429)).toBe(false);
    expect(isApifyAuthFailure(500)).toBe(false);
  });
  it('allows only OLX, preserving imobiliare Firecrawl behavior', () => {
    const state = createRunState().apify;
    expect(shouldAttemptApify('https://www.olx.ro/api/v1/offers/', state, false)).toBe(true);
    expect(shouldAttemptApify('https://imobiliare.ro/oferta/apartament', state, false)).toBe(false);
    expect(shouldAttemptApify('https://olx.ro.attacker.example/', state, false)).toBe(false);
  });
  it('never calls again after an auth failure, a source pause or the per-run limit', () => {
    const state = createRunState().apify;
    const url = 'https://www.olx.ro/api/v1/offers/';
    expect(shouldAttemptApify(url, { ...state, stopped: true }, false)).toBe(false);
    expect(shouldAttemptApify(url, state, true)).toBe(false);
    expect(shouldAttemptApify(url, { ...state, attempts: state.maxCalls }, false)).toBe(false);
  });
});
