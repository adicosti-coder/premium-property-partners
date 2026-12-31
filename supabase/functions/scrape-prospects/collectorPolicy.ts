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
  last?: { status: number; ok: boolean; len: number; budget?: boolean; reasonKind?: string },
): string {
  if (!last) return `${label}: nicio cerere trimisă (buget proxy epuizat sau eroare înainte de rețea)`;
  if (last.budget) return `${label}: buget proxy de căutare epuizat pe această rulare (nu timeout)`;
  if (last.ok && last.len > 0) return `${label}: Selector not found — pagina s-a încărcat (${last.len} caractere) dar nu am găsit carduri de anunț`;
  if (last.status === 403 || last.status === 503) return `${label}: Cloudflare/anti-bot blocked (HTTP ${last.status}), proxy-ul nu a reușit`;
  if (last.status === 402) {
    // The 402 here is usually Firecrawl's synthetic reserve refusal, not a
    // provider with no credits (20 Dec 2026: internal daily cap 156/160,
    // monthly balance 3,580/5,000, reported as "proxy no credits" and an
    // incident asking to add credits). Name the real cause; only a genuine
    // provider pause / monthly cap keeps the HTTP 402 wording that opens
    // the proxy_no_credits incident.
    if (last.reasonKind === 'daily_cap') return `${label}: plafonul zilnic intern Firecrawl a fost atins; se resetează la miezul nopții (Europe/Bucharest), nu e lipsă de credite la furnizor`;
    if (last.reasonKind === 'daily_reserve') return `${label}: felia zilnică Firecrawl rezervată recuperării telefoanelor nu poate fi folosită de colectare; se eliberează la 21:00 (Europe/Bucharest), nu e lipsă de credite la furnizor`;
    if (last.reasonKind === 'monthly_cap') return `${label}: cota lunară Firecrawl a fost atinsă (HTTP 402)`;
    if (last.reasonKind === 'paused_402') return `${label}: Firecrawl este pe pauză după un 402 real de la furnizor (HTTP 402)`;
    return `${label}: rezervarea Firecrawl a fost refuzată, cauza nu reiese din contor (HTTP 402 sintetic)`;
  }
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
 *
 * Diagnostic 27 dec 2026 (26 dec 12:00/18:00 runs): that bound was the
 * +20 s grace itself (42 s + 20 s = 62 s), and serial detail hydrations
 * ate it — search ended ~26 s, details ended 48 s and 64 s, so the other
 * ~13 already-read cards were rejected `buget_timp_expirat`, 0 new. The
 * grace exists for cheap processing of already-read cards, not for
 * starting another 15–32 s detail fetch. A hydration may therefore
 * start only before the soft runtime budget (42 s); cards left after
 * it are saved from card facts in pass 1 of runTwoPassCards and
 * completed on the next revisit, which already exists.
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
  // Blocked hosts may start a hydration past the soft guard, but never
  // past the soft runtime budget: the +20 s grace is for processing the
  // cards already read, not for another detail fetch (27 dec 2026).
  return isKnownBlockedHost(opts.url) && opts.elapsedMs < opts.maxRuntimeMs;
}

/**
 * Direct-portal page rotation. Diagnostic 19 dec 2026: imobiliare.ro and
 * Storia brought 0 new listings for two mornings although every run read
 * 15 cards. The direct URL ignores the keyword's zone/rooms — only
 * transaction, category and the explicit "pagina N" vary — so 45 active
 * Storia sale keywords and 24 imobiliare.ro sale keywords all read the
 * identical first page, and the per-query cap (15) cuts that page before
 * anything below the top cards is ever seen. Keyword rotation cannot fix
 * a URL that does not change with the keyword.
 *
 * Storia answers a direct fetch, so it reads page 1 plus a rotating
 * page 2/3 (6-hour slots) in the same query. imobiliare.ro goes through
 * the proxy and two sequential pages blew the run budget, so it reads a
 * single page rotating 1-2-1-3 across slots: fresh page 1 at least every
 * other run, backlog pages in between. An explicit "pagina N" keyword
 * always wins and reads only that page.
 */
export function directSearchPages(
  platform: string,
  explicitPage: number,
  now = Date.now(),
): number[] {
  if (explicitPage > 1) return [explicitPage];
  const slot = Math.floor(now / (6 * 3_600_000));
  if (/storia/i.test(platform)) return [1, 2 + (slot % 2)];
  return [[1, 2, 1, 3][slot % 4]];
}

/**
 * imobiliare.ro owner-list search URL. Diagnostic 22 dec 2026: the portal's
 * page parameter is `page=`, not `pagina=` — the old `&pagina=2/3` was
 * ignored, so the 1-2-1-3 rotation re-read page 1 every run (4 runs,
 * 15 cards each, only 16 distinct listings seen in 36 h, 0 new). Without
 * `sort=latest` the default relevance order also keeps promoted old cards
 * on top, so a fresh owner listing may not reach the first pages for days.
 * Newest-first plus the real page parameter makes each rotated page the
 * next slice of fresh listings.
 */
export function imobiliareSearchUrl(
  transaction: string,
  category: string,
  page: number,
): string {
  const base = `https://www.imobiliare.ro/${transaction}-${category}/judetul-timis/timisoara?tip_proprietar=persoana-fizica&sort=latest`;
  return page > 1 ? `${base}&page=${page}` : base;
}

/**
 * Merge page 1 with the rotating page without the cap starving the
 * rotating page: a third of the slots are reserved for cards only the
 * rotating page brought, the rest fill from page 1, then any remaining
 * rotating cards. Deduped by URL.
 */
export function mergeRotatedPageResults<T extends { url: string }>(
  first: T[],
  rotated: T[],
  max: number,
): T[] {
  if (max <= 0) return [];
  const seen = new Set<string>();
  const take = (rows: T[], limit: number, out: T[]) => {
    for (const row of rows) {
      if (out.length >= limit) break;
      if (seen.has(row.url)) continue;
      seen.add(row.url);
      out.push(row);
    }
  };
  const reserved: T[] = [];
  const firstUrls = new Set(first.map((r) => r.url));
  take(rotated.filter((r) => !firstUrls.has(r.url)), Math.floor(max / 3), reserved);
  const out: T[] = [];
  take(first, max - reserved.length, out);
  out.push(...reserved);
  take(rotated, max, out);
  take(first, max, out);
  return out;
}

/**
 * Identity of a direct-portal search: for Storia/imobiliare.ro the URL
 * depends only on platform, transaction, category and explicit page, so
 * keywords differing only by zone/rooms are the same search. Returns
 * null for portals whose direct search uses the keyword text.
 */
export function directIntentKey(platform: string, query: string): string | null {
  const p = platform.toLowerCase();
  if (p.includes('anunturi-imobiliare')) return null;
  // Diagnostic 23 dec 2026: the Anuntul.ro direct search now reads BOTH
  // transactions (vanzari + inchirieri) in one query, ignoring keyword
  // transaction/category, so every Anuntul.ro keyword is the same search.
  // Keeping both keywords would re-read both pages and burn a second
  // slot; alternating sale/rent across runs was the old defect.
  if (p.includes('anuntul')) return 'anuntul|both';
  if (!p.includes('storia') && !p.includes('imobiliare')) return null;
  const q = query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const transaction = /\b(inchiriere|inchiriat|chirie)\b/.test(q) ? 'rent' : 'sale';
  const category = /\b(casa|vila|case|vile)\b/.test(q)
    ? 'house'
    : /\b(teren|terenuri)\b/.test(q)
      ? 'land'
      : 'apartment';
  const page = Number(q.match(/\bpagina\s*([1-3])\b/)?.[1] ?? 1);
  return `${p.includes('storia') ? 'storia' : 'imobiliare'}|${transaction}|${category}|${page}`;
}

/** Keep only the first keyword per identical direct-portal search. */
export function dedupeDirectIntentQueries<T extends { platform: string; query: string }>(
  queries: T[],
  now = Date.now(),
): T[] {
  const seen = new Set<string>();
  const deduped = queries.filter((q) => {
    const key = directIntentKey(q.platform, q.query);
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Diagnostic 22 dec 2026: imobiliare.ro ran only its sale search — the
  // rent search is second-depth for the same platform, so the runtime
  // guard deferred it every run (all proxy-logged searches 20-22 dec are
  // vanzare-apartamente). Alternate which transaction leads by run slot,
  // so rent gets the guaranteed first slot on odd slots instead of never.
  const slot = Math.floor(now / (6 * 3_600_000));
  if (slot % 2 === 1) {
    const keyOf = (q: T) => directIntentKey(q.platform, q.query) ?? '';
    const rentIdx = deduped.findIndex((q) => keyOf(q).startsWith('imobiliare|rent|'));
    const saleIdx = deduped.findIndex((q) => keyOf(q).startsWith('imobiliare|sale|'));
    if (rentIdx > saleIdx && saleIdx >= 0) {
      const [rent] = deduped.splice(rentIdx, 1);
      deduped.splice(saleIdx, 0, rent);
    }
  }
  return deduped;
}

/**
 * Slow direct-portal queries first. Diagnostic 19 dec 2026, 12:00 run:
 * the imobiliare.ro proxy search finished at 10:00:53 UTC, 47 s into a
 * run with a 42 s soft budget — the runtime guard then discarded 14 of
 * the 15 fetched cards unprocessed (1 category page tallied, 0 new,
 * 0 updated), although the proxy call had already been paid for. The
 * 06:00 run processed only 8 of 15 the same way. Blocked-host direct
 * searches (imobiliare.ro/OLX, proxy-bound) must start in the first
 * batch, not behind fast portals whose cards process in seconds.
 * Stable partition: relative order inside each group is preserved.
 */
export function prioritizeSlowDirectQueries<T extends { platform: string }>(queries: T[]): T[] {
  const slow = (p: string) => /imobiliare\.ro/i.test(p) && !/anunturi-imobiliare/i.test(p) || /^olx$/i.test(p.trim());
  return [...queries.filter((q) => slow(q.platform)), ...queries.filter((q) => !slow(q.platform))];
}

/**
 * Two-pass processing of one fetched page (29 dec 2026, approved by
 * Adrian after the 06:00 imobiliare.ro run failed with HTTP 500,
 * failures 2 and 10 `buget_timp_expirat` rejections, 0 new, after
 * 13 + 14 new the day before).
 *
 * The old serial loop interleaved cheap card processing with detail
 * hydration: a hydration started before the 42 s soft budget could
 * still consume the whole +20 s grace (or fail slowly, HTTP 500),
 * and every card behind it — already read, already paid for through
 * the proxy — was rejected `buget_timp_expirat` unprocessed. The
 * 27 dec repair (shouldHydrateDetail never starts past 42 s) only
 * bounded where a hydration may START, not how long it may run.
 *
 * Pass 1 therefore processes EVERY fetched card cheaply, from card
 * facts only, with no time gate at all: a card already read is never
 * rejected on time budget again. That stays bounded by the per-query
 * card cap and by queriesToStart, which still defers second-depth
 * queries past the soft budget — only cards of a page already
 * fetched are guaranteed processing. Cards that need the detail page
 * queue a hydration job instead of opening it inline.
 *
 * Pass 2 then hydrates the queued jobs in order, each start gated by
 * the caller (shouldHydrateDetail: soft budget + per-query cap), in
 * whatever budget remains. A hydration that runs long, fails or is
 * skipped by the gate can no longer take any other card down with
 * it: every card was already saved/refreshed/rejected on its card
 * facts in pass 1, and an unhydrated card keeps the existing
 * completion-on-revisit semantics. One job per hydration key, so the
 * same listing sighted twice on a page hydrates at most once.
 *
 * A cheap-processing failure on one card likewise does not stop the
 * rest of the page when the caller supplies onCheapError; without a
 * handler the error propagates, as before.
 */
export interface TwoPassResult {
  cheapProcessed: number;
  cheapFailed: number;
  hydrationQueued: number;
  /** Hydrations started (success or failure); the per-query cap counts attempts. */
  hydrationAttempted: number;
  hydrationSkipped: number;
  hydrationFailed: number;
}

export async function runTwoPassCards<Card, Job>(
  cards: readonly Card[],
  opts: {
    processCheap: (card: Card, queueHydration: (job: Job) => void) => Promise<void>;
    shouldHydrate: (job: Job, hydratedThisQuery: number) => boolean;
    hydrate: (job: Job) => Promise<void>;
    hydrationKey?: (job: Job) => string;
    onCheapError?: (card: Card, error: unknown) => void;
    onHydrationSkipped?: (job: Job, hydratedThisQuery: number) => void;
    onHydrationError?: (job: Job, error: unknown) => void;
  },
): Promise<TwoPassResult> {
  const result: TwoPassResult = {
    cheapProcessed: 0,
    cheapFailed: 0,
    hydrationQueued: 0,
    hydrationAttempted: 0,
    hydrationSkipped: 0,
    hydrationFailed: 0,
  };
  const jobs: Job[] = [];
  const queuedKeys = new Set<string>();
  const queueHydration = (job: Job) => {
    if (opts.hydrationKey) {
      const key = opts.hydrationKey(job);
      if (queuedKeys.has(key)) return;
      queuedKeys.add(key);
    }
    jobs.push(job);
  };

  // Pass 1: every fetched card, cheap, no time gate.
  for (const card of cards) {
    try {
      await opts.processCheap(card, queueHydration);
      result.cheapProcessed++;
    } catch (error) {
      if (!opts.onCheapError) throw error;
      result.cheapFailed++;
      opts.onCheapError(card, error);
    }
  }
  result.hydrationQueued = jobs.length;

  // Pass 2: detail hydration in the remaining budget. A long or
  // failing hydration only consumes its own slot; the gate decides
  // whether the next one may still start.
  for (const job of jobs) {
    if (!opts.shouldHydrate(job, result.hydrationAttempted)) {
      result.hydrationSkipped++;
      opts.onHydrationSkipped?.(job, result.hydrationAttempted);
      continue;
    }
    try {
      await opts.hydrate(job);
      result.hydrationAttempted++;
    } catch (error) {
      result.hydrationFailed++;
      result.hydrationAttempted++;
      opts.onHydrationError?.(job, error);
    }
  }
  return result;
}

/**
 * Identity key for an already-known listing URL. Stored rows mix
 * www/bare hosts (378 www vs 148 bare imobiliare.ro rows on 19 dec
 * 2026) while fetched cards are normalised to the bare host, so a raw
 * string match missed known listings and would re-insert them as
 * duplicates once processing resumed. Compare normalised keys; keep
 * the stored source_url itself for updates.
 */
export function existingUrlKey(raw: string | null | undefined): string {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    url.hash = '';
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^(utm_|fbclid$|gclid$|ref$|source$)/i.test(key)) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    url.pathname = url.pathname.replace(/\/$/, '');
    return url.toString();
  } catch {
    return raw.trim();
  }
}

/**
 * Unknown cards first within one fetched page. Diagnostic 19 dec 2026
 * evening: imobiliare.ro read pages 1 (18:00) and 3 (22:00) in the
 * 1-2-1-3 rotation and both brought a true zero — 15 cards each, all
 * already known (created Sep–15 Dec) or agency. A portal page holds
 * 30 cards but the per-query cap kept only the first 15, so the second
 * half of every page was never seen on any rotation slot, and the
 * known promoted cards at the top filled every batch. Parse the whole
 * page, then let cards the database does not know yet take the capped
 * slots; known cards only fill what remains (their last_seen refresh
 * and price-drop check still happen when slots are free). Identity
 * goes through existingUrlKey, the same key the known set is built with.
 */
export function prioritizeUnknownCards<T extends { url: string }>(
  cards: T[],
  knownKeys: ReadonlySet<string>,
  max: number,
): T[] {
  if (max <= 0) return [];
  const unknown: T[] = [];
  const known: T[] = [];
  for (const card of cards) {
    (knownKeys.has(existingUrlKey(card.url)) ? known : unknown).push(card);
  }
  return [...unknown, ...known].slice(0, max);
}

/**
 * Per-run query selection with a guaranteed first slot per platform.
 * Diagnostic 20 dec 2026: Anuntul.ro brought 0 new in 24 h and no cron
 * run on 19 Dec reported it. The interleave gave every platform a slot,
 * but prioritizeSlowDirectQueries then partitioned ALL OLX/imobiliare.ro
 * queries (58 + 26 active keywords) ahead of the rest and the cap
 * (slice 12) kept only slow portals — Anuntul.ro's first query sat at
 * position 63, Homezz/Publi24/Storia likewise starved on every cron run
 * after that repair went live. Selection must cap per platform, not
 * per speed: the first query of every platform enters first (slow
 * proxy-bound ones lead, so they still start in the first batch), then
 * second queries round-robin, and so on, until the cap. A platform
 * with two keywords (Anuntul.ro) can no longer be crowded out by a
 * platform with sixty.
 */
export function selectRunQueries<T extends { platform: string }>(
  queries: T[],
  limit: number,
): T[] {
  if (limit <= 0) return [];
  const slow = (platform: string) =>
    /imobiliare\.ro/i.test(platform) && !/anunturi-imobiliare/i.test(platform)
    || /^olx$/i.test(platform.trim());
  const groups = new Map<string, T[]>();
  for (const q of queries) {
    if (!groups.has(q.platform)) groups.set(q.platform, []);
    groups.get(q.platform)!.push(q);
  }
  // Slow platforms first within each round; appearance order otherwise.
  const orderedGroups = [...groups.values()].sort((a, b) =>
    Number(slow(b[0].platform)) - Number(slow(a[0].platform)));
  const out: T[] = [];
  for (let depth = 0; out.length < limit; depth++) {
    let added = false;
    for (const group of orderedGroups) {
      if (out.length >= limit) break;
      if (group[depth]) { out.push(group[depth]); added = true; }
    }
    if (!added) break;
  }
  return out;
}

/**
 * Execution batches for one run. The comment in scrape-prospects always
 * said cron sweeps run 4-wide, but the code ran 2-wide: the first batch
 * was exactly the two slow proxy-bound portals (imobiliare.ro + OLX),
 * and when that batch alone ate the 42 s soft budget (21 Dec 2026,
 * 06:00 and 12:00 runs finished at ~44 s with only those two searches
 * reported) the runtime guard broke the loop before any fast portal
 * started — Anuntul.ro, Homezz, Publi24 and Storia were selected by
 * selectRunQueries yet never executed, a third morning of Anuntul.ro
 * zero that selection alone could not fix. Four-wide puts fast direct
 * portals in the first batch beside the slow ones.
 *
 * Diagnostic 24 dec 2026: four-wide still left two of the six active
 * portals (Homezz, Anuntul.ro) to the second batch, and when the
 * first batch ran 69 s the 30 s start grace had already expired, so
 * they never started at all that run. Six-wide puts the first query
 * of every active portal (imobiliare.ro, OLX, Storia, Publi24,
 * Homezz, Anuntul.ro — selectRunQueries orders first queries before
 * second-depth ones) in the first batch, starting in parallel on
 * separate hosts at t=0.
 */
export const COLLECTOR_BATCH_SIZE = 6;

/**
 * Which queries of a batch may still start. Within the soft budget,
 * all of them. Past it, only the first query of a platform that has
 * not started yet this run — the per-platform slot selectRunQueries
 * guarantees must be an execution guarantee, not just a selection
 * one, so it has no expiry: it is bounded by one query per platform,
 * while second-depth queries of an already-started platform defer
 * to the next run instead of extending this one. (The old 30 s
 * ceiling is what dropped Homezz/Anuntul.ro from the 24 dec 2026
 * 06:00 run entirely.)
 */
export function queriesToStart<T extends { platform: string }>(opts: {
  elapsedMs: number;
  maxRuntimeMs: number;
  batch: T[];
  startedPlatforms: ReadonlySet<string>;
}): T[] {
  if (opts.elapsedMs <= opts.maxRuntimeMs) return opts.batch;
  return opts.batch.filter((q) => !opts.startedPlatforms.has(q.platform));
}

/**
 * Anuntul.ro list URLs: both transactions, every run. Diagnostic
 * 23 dec 2026: one transaction per run (keyword intent) plus
 * second-depth deferral past the soft budget meant sale and rent
 * alternated and a fresh rent listing could wait several runs.
 * The city pool is tiny (19 sale + 15 rent cards live), so both
 * pages fit one direct query with no proxy credits.
 */
export function anuntulSearchUrls(): string[] {
  // Lărgire 31 dec 2026: zero noi 10 zile pe aceleași 15 carduri ale
  // paginii 1 Timișoara. Aceeași citire directă gratuită (fără
  // Firecrawl) citește acum și pagina 2 plus lista pe tot județul
  // Timiș (Giroc, Dumbrăvița, Moșnița), ambele tranzacții, în paralel;
  // deduplicarea existentă pe URL taie suprapunerile dintre liste.
  const base = 'https://www.anuntul.ro/anunturi-imobiliare';
  return [
    `${base}-vanzari/toate/judetul-timis/timisoara`,
    `${base}-inchirieri/toate/judetul-timis/timisoara`,
    `${base}-vanzari/toate/judetul-timis/timisoara?page=2`,
    `${base}-inchirieri/toate/judetul-timis/timisoara?page=2`,
    `${base}-vanzari/toate/judetul-timis`,
    `${base}-inchirieri/toate/judetul-timis`,
  ];
}

/**
 * Partial-read retry for Anuntul.ro. Three runs (20 dec 22:00,
 * 22 dec 12:00 and 22:00) parsed exactly 1 card from a page that
 * normally holds 15-19, with no fetch error — a truncated/challenge
 * page accepted as ok. Below 5 cards is not a plausible city pool,
 * so the direct fetch is retried once and the fuller parse wins.
 */
export function shouldRetryAnuntulRead(cards: number): boolean {
  return cards < 5;
}

/**
 * Merge the sale and rent pages into one capped batch: unknown
 * cards first (interleaved sale/rent, so neither transaction's new
 * listings starve), then known cards interleaved the same way, so
 * rent knowns still get their last_seen refresh when slots remain
 * instead of sale knowns filling the whole cap.
 */
export function mergeAnuntulCards<T extends { url: string }>(
  sale: T[],
  rent: T[],
  knownKeys: ReadonlySet<string>,
  max: number,
): T[] {
  if (max <= 0) return [];
  const seen = new Set<string>();
  const interleave = (a: T[], b: T[]): T[] => {
    const out: T[] = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i]) out.push(a[i]);
      if (b[i]) out.push(b[i]);
    }
    return out;
  };
  const unknown = interleave(
    sale.filter((c) => !knownKeys.has(existingUrlKey(c.url))),
    rent.filter((c) => !knownKeys.has(existingUrlKey(c.url))),
  );
  const known = interleave(
    sale.filter((c) => knownKeys.has(existingUrlKey(c.url))),
    rent.filter((c) => knownKeys.has(existingUrlKey(c.url))),
  );
  const out: T[] = [];
  for (const card of [...unknown, ...known]) {
    if (out.length >= max) break;
    const key = existingUrlKey(card.url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(card);
  }
  return out;
}

/**
 * Auction/category pages are never individual listings (29 dec 2026):
 * imobiliare.ro/licitatii/judetul-timis entered collection as a fake
 * listing titled „Executări silite în Județul Timiș", with a RON price
 * stored as EUR and an unproven recovered phone, agency suspicion 85
 * with no agency proven. The page lists many different properties, so
 * no card fact on it belongs to a single seller. Reject by URL segment
 * on any source, and by generic category title when the URL shape is
 * unknown. A real offer merely mentioning enforcement in its title
 * („Apartament … executare silită") does not match: only titles that
 * START as a category heading are generic.
 */
export function isAuctionCategoryPage(
  url: string | null | undefined,
  title: string | null | undefined,
): boolean {
  const path = String(url || '').toLowerCase().split(/[?#]/)[0];
  if (/\/(licitatii|licitatie|executari-silite)(\/|$)/.test(path)) return true;
  const t = String(title || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return /^executari silite\b/.test(t)
    || /^licitatii\b/.test(t)
    || /\blicitatii (imobiliare|in judetul)\b/.test(t);
}
