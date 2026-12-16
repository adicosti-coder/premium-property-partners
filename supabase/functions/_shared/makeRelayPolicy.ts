// Politica pură a circuit breaker-ului Make: 410/404 înseamnă webhook
// șters sau dezactivat, deci trimiterea se oprește curat în loc să îngroape
// fiecare eveniment nou în DLQ fără alertă.

export function isMakeTerminalStatus(status: number | undefined): boolean {
  return status === 410 || status === 404;
}

export const MAKE_WEBHOOK_GONE_METRIC = "make.webhook_gone";

/** Fereastra în care o defecțiune terminală recentă ține circuitul deschis. */
export const MAKE_CIRCUIT_WINDOW_MS = 24 * 3600_000;

export function circuitIsOpen(
  lastTerminalAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!lastTerminalAt) return false;
  const t = new Date(lastTerminalAt).getTime();
  if (!Number.isFinite(t)) return false;
  return now - t < MAKE_CIRCUIT_WINDOW_MS;
}
