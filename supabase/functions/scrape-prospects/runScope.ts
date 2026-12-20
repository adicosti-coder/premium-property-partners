import { AsyncLocalStorage } from "node:async_hooks";
// Edge isolates may serve several requests; telemetry and per-run budgets must never share mutable state.
export const createRunState = () => ({
  apify: { attempts: 0, olxAttempts: 0, ok: 0, olxOk: 0, lastStatus: 0, lastError: '', missingToken: false, stopped: false, maxCalls: 4 },
  apifyPaused: false,
  firecrawlSuccessDomains: new Set<string>(),
  budget: { searchPages: 0, searchByHost: {} as Record<string, number>, detailPages: 0, maxSearchPages: 6, maxDetailPages: 5 },
  lastFetch: {} as Record<string, { status: number; ok: boolean; len: number; budget: boolean; reasonKind?: string }>,
  platformReport: {} as Record<string, { searches: number; cards: number; failures: number; last_error: string | null }>,
  client: null as any,
  olxFeed: { offers: 0, kept: 0, business: 0 },
  collection: {} as Record<string, { new: number; updated: number; rejected: Record<string, number> }>,
});
export const runScope = new AsyncLocalStorage<ReturnType<typeof createRunState>>();
export function runState() {
  const state = runScope.getStore();
  if (!state) throw new Error('Scraper request scope missing');
  return state;
}
/** Count one outcome for a source in this run's collection report. */
export function tally(source: string, kind: 'new' | 'updated' | 'rejected', reason = 'alt_motiv', n = 1) {
  if (n <= 0) return;
  const slot = (runState().collection[source || 'Necunoscut'] ??= { new: 0, updated: 0, rejected: {} });
  if (kind === 'rejected') slot.rejected[reason] = (slot.rejected[reason] ?? 0) + n;
  else slot[kind] += n;
}
