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

/**
 * Doar un 410/404 primit real de la Make poate deschide sau prelungi circuitul.
 * Un eveniment oprit de circuit nu are un răspuns HTTP propriu; dacă i-am
 * păstra 410 în DLQ, fiecare blocare ar reporni fereastra de 24h la citire.
 */
export function makeRelayDlqLastStatus(
  status: number | undefined,
  blockedByCircuit = false,
): number | null {
  return blockedByCircuit ? null : status ?? null;
}
