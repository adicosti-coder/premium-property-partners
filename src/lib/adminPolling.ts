// Politica unică de polling Admin (Adrian, 2026-12-19): niciun polling nu
// rulează cu fila ascunsă. React Query o aplică global prin
// `refetchIntervalInBackground: false` în src/App.tsx (toate
// refetchInterval-urile din Admin se opresc în fundal); intervalele manuale
// trec numai prin useVisibleInterval, care sare peste tick-urile din fundal
// și face o reîmprospătare imediată la revenirea în filă.

export type VisibilityStateLike = "visible" | "hidden" | "prerender" | string;

export function shouldRunPoll(visibilityState: VisibilityStateLike | undefined): boolean {
  // Fără document (SSR/teste) polling-ul nu pornește din politică; în browser
  // rulează doar când fila e vizibilă.
  return visibilityState === "visible";
}

export function pollDelayMs(delayMs: number | null | undefined): number | null {
  if (delayMs == null || !Number.isFinite(delayMs) || delayMs <= 0) return null;
  return delayMs;
}
