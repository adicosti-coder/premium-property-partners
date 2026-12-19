import { useEffect, useRef } from "react";
import { pollDelayMs, shouldRunPoll } from "@/lib/adminPolling";

/**
 * Singurul interval manual permis în Admin (politica din
 * src/lib/adminPolling.ts): tick-urile sunt sărite cât fila e ascunsă, iar la
 * revenirea în filă callback-ul rulează o dată imediat, ca datele să nu
 * aștepte următorul tick. `delayMs: null` oprește polling-ul.
 */
export function useVisibleInterval(callback: () => void, delayMs: number | null): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const delay = pollDelayMs(delayMs);

  useEffect(() => {
    if (delay == null) return;
    const tick = () => {
      if (shouldRunPoll(document.visibilityState)) callbackRef.current();
    };
    const id = window.setInterval(tick, delay);
    const onVisibility = () => {
      if (shouldRunPoll(document.visibilityState)) callbackRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [delay]);
}
