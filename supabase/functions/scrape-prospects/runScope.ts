import { AsyncLocalStorage } from "node:async_hooks";
// Edge isolates may serve several requests; telemetry and per-run budgets must never share mutable state.
export const createRunState = () => ({
  apify: { attempts: 0, ok: 0, lastStatus: 0, lastError: '', missingToken: false, stopped: false, maxCalls: 2 },
  apifyPaused: false,
  firecrawlSuccessDomains: new Set<string>(),
  budget: { searchPages: 0, detailPages: 0, maxSearchPages: 2, maxDetailPages: 5 },
  lastFetch: {} as Record<string, { status: number; ok: boolean; len: number; budget: boolean }>,
  platformReport: {} as Record<string, { searches: number; cards: number; failures: number; last_error: string | null }>,
  client: null as any,
});
export const runScope = new AsyncLocalStorage<ReturnType<typeof createRunState>>();
export function runState() {
  const state = runScope.getStore();
  if (!state) throw new Error('Scraper request scope missing');
  return state;
}
