// Pure collector policies (unit-tested from src/lib/collectorPolicy.test.ts).
// Diagnostic 14–15 dec 2026: imobiliare.ro timed out on every run and OLX runs
// were labelled "Timeout" although Apify succeeded. Causes found in code:
//  1. Known Cloudflare-blocked hosts (imobiliare.ro, olx.ro) were fetched
//     directly first (2 attempts), then again directly inside the proxy
//     fallback (25 s), and only then via Firecrawl — one search could burn
//     most of the 42 s run budget before any card was read.
//  2. The proxy search budget (2 pages) was shared across all platforms, so
//     the first portals starved the rest; a budget-exhausted fetch overwrote
//     the host's lastFetch with status 0 and was reported as a timeout.
//  3. Keyword rotation sorted by oldest attempt first, so proven keywords
//     did not actually lead their platform queue.

/** Hosts that block datacenter fetches; go straight to the proxy for them. */
export function isKnownBlockedHost(url: string): boolean {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return false; }
  return host === 'imobiliare.ro' || host === 'olx.ro';
}

/**
 * Per-host proxy search-page cap for one run. OLX gets more because its
 * offers feed is Apify-backed (no Firecrawl credits) and 94% of offers are
 * agencies filtered before saving, so it needs more samples per run.
 * Firecrawl credit use stays capped separately by firecrawl_reserve_credits.
 */
export function searchBudgetForHost(host: string): number {
  const h = host.toLowerCase().replace(/^www\./, '');
  if (h === 'olx.ro') return 4;
  if (h === 'imobiliare.ro') return 2;
  return 2;
}

/** Total proxy search pages across hosts in one run. */
export const MAX_SEARCH_PAGES_PER_RUN = 6;
/** Proxy detail pages (price/phone/photos) in one run. */
export const MAX_DETAIL_PAGES_PER_RUN = 5;

export interface KeywordRow {
  keyword: string;
  platform: string;
  consecutive_zero?: number | null;
  success_count?: number | null;
  last_success_at?: string | null;
  last_zero_at?: string | null;
}

/**
 * Proven keywords first within their platform, without starving exploration:
 * score rewards successes, penalises consecutive zeros and very recent
 * success (same URLs again), and gives a small bonus for not having been
 * attempted in over a day so stale keywords still rotate in.
 */
export function keywordScore(k: KeywordRow, now = Date.now()): number {
  const success = k.success_count ?? 0;
  const zeros = k.consecutive_zero ?? 0;
  const lastSuccess = k.last_success_at ? Date.parse(k.last_success_at) : 0;
  const hoursSinceSuccess = lastSuccess ? (now - lastSuccess) / 3_600_000 : 999;
  const recentPenalty = hoursSinceSuccess < 8 ? 20 : hoursSinceSuccess < 24 ? 8 : 0;
  const attempted = Math.max(lastSuccess || 0, k.last_zero_at ? Date.parse(k.last_zero_at) || 0 : 0);
  const staleBonus = attempted && now - attempted > 24 * 3_600_000 ? 3 : 0;
  // Diagnostic 16 dec 2026: success_count is cumulative and unbounded
  // (Storia winners at 500+, OLX at 269–287), so the 20-point recent
  // penalty never rotated them out — every run re-read the same first
  // page and saved 0 new (Storia 30 updated, Anuntul/OLX likewise).
  // Cap the success reward so recency actually rotates the queue.
  const successReward = Math.min(success, 25);
  return successReward - zeros * 2 - recentPenalty + staleBonus;
}

export function sortKeywords<T extends KeywordRow>(rows: T[], now = Date.now()): T[] {
  const attempted = (k: KeywordRow) =>
    Math.max(Date.parse(k.last_success_at ?? '') || 0, Date.parse(k.last_zero_at ?? '') || 0);
  return [...rows].sort((a, b) => keywordScore(b, now) - keywordScore(a, now) || attempted(a) - attempted(b));
}

/** Human reason for a platform that returned no cards, from its last fetch. */
export function describeFailureReason(
  label: string,
  last?: { status: number; ok: boolean; len: number; budget?: boolean },
): string {
  if (!last) return `${label}: nicio cerere trimisă (buget proxy epuizat sau eroare înainte de rețea)`;
  if (last.budget) return `${label}: buget proxy de căutare epuizat pe această rulare (nu timeout)`;
  if (last.ok && last.len > 0) return `${label}: Selector not found — pagina s-a încărcat (${last.len} caractere) dar nu am găsit carduri de anunț`;
  if (last.status === 403 || last.status === 503) return `${label}: Cloudflare/anti-bot blocked (HTTP ${last.status}), proxy-ul nu a reușit`;
  if (last.status === 402) return `${label}: Cloudflare/anti-bot blocked, iar serviciul proxy de rezervă nu mai are credite (HTTP 402)`;
  if (last.status === 429) return `${label}: Rate limited (HTTP 429), proxy-ul nu a reușit`;
  if (last.status === 0) return `${label}: Timeout / fără răspuns`;
  return `${label}: HTTP ${last.status}`;
}

/**
 * Detail-page hydration gate. Diagnostic 15 dec 2026 (18:00 run): the two
 * new imobiliare.ro listings were saved incomplete (no price/surface/phone/
 * photos) and no detail request was ever attempted for them — the soft time
 * guard (runtime − 10 s) had already closed because the Firecrawl stealth
 * search itself can take ~30 s of the 42 s run budget, while the detail
 * budget (5/run) was almost untouched. The AI enrichment worker cannot
 * complete them afterwards: it only picks confirmed owners that are active
 * (prospect_type='proprietar' AND is_active), and incomplete listings are
 * parked inactive as 'necunoscut'. Completion must happen at ingest, so a
 * new incomplete listing from a known blocked host may still hydrate after
 * the soft guard, bounded by the per-query cap and the detail budget; the
 * insert then happens even if the runtime guard trips on the next result.
 */
export function shouldHydrateDetail(opts: {
  needsDetails: boolean;
  elapsedMs: number;
  maxRuntimeMs: number;
  hydratedThisQuery: number;
  url: string;
}): boolean {
  if (!opts.needsDetails) return false;
  // Anunțul/Publi24 detail pages fetch directly (no proxy credits unless
  // blocked, and then the detail budget binds), so their per-query cap can
  // be higher: phone/photos live only on the detail page there.
  const host = (() => { try { return new URL(opts.url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } })();
  const cap = host === 'anuntul.ro' || host === 'publi24.ro' ? 6 : 2;
  if (opts.hydratedThisQuery >= cap) return false;
  if (opts.elapsedMs < opts.maxRuntimeMs - 10_000) return true;
  return isKnownBlockedHost(opts.url) && opts.elapsedMs < opts.maxRuntimeMs + 20_000;
}
