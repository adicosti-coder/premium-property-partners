/**
 * Runs `cb` after the browser has painted the next frame. First-interaction
 * triggers (tap, scroll, key) use it so mounting deferred widgets never runs
 * inside the visitor's tap and inflates INP.
 */
export function deferPastPaint(cb: () => void): void {
  if (typeof window === "undefined" || typeof requestAnimationFrame !== "function") {
    setTimeout(cb, 0);
    return;
  }
  requestAnimationFrame(() => setTimeout(cb, 0));
}
