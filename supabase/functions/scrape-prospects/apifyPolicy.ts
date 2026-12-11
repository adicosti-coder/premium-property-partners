// Pure policy: authentication errors cannot recover by retry, and Apify is OLX-only.
export const isApifyAuthFailure = (status: number) => status === 401 || status === 403;
export function shouldAttemptApify(url: string, state: { attempts: number; maxCalls: number; stopped: boolean }, paused: boolean): boolean {
  let host = ''; try { host = new URL(url).hostname; } catch { return false; }
  return /^(?:www\.)?olx\.ro$/i.test(host) && !paused && !state.stopped && state.attempts < state.maxCalls;
}
