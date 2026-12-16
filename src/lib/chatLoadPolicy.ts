/**
 * When the floating chat (Andrei) bundle may load.
 *
 * Loading it during the visitor's first interaction competes with the
 * response to that tap and inflates INP, so passive triggers only schedule
 * the load for browser idle time after the interaction. Scrolling and
 * pointer movement never trigger the load at all: they are not intent to
 * chat, and they fire constantly. An explicit open request
 * (`open-ai-chatbot`) bypasses this policy and loads immediately.
 */
export const CHAT_LOAD_EVENTS = ["pointerdown", "touchstart", "keydown"] as const;

/** Upper bound on the idle wait, so the chat still appears promptly. */
export const CHAT_LOAD_IDLE_TIMEOUT_MS = 3000;

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
};

/**
 * Runs `cb` when the browser is idle (bounded by the timeout above), or on
 * a short timer where requestIdleCallback is unavailable. Returns a cancel
 * function.
 */
export function scheduleChatLoad(cb: () => void, win: IdleWindow = window): () => void {
  if (typeof win.requestIdleCallback === "function") {
    const id = win.requestIdleCallback(cb, { timeout: CHAT_LOAD_IDLE_TIMEOUT_MS });
    return () => win.cancelIdleCallback?.(id);
  }
  const id = win.setTimeout(cb, 1000);
  return () => win.clearTimeout(id);
}
