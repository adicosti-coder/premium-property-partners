import { describe, expect, it, vi } from "vitest";
import { CHAT_LOAD_EVENTS, CHAT_LOAD_IDLE_TIMEOUT_MS, scheduleChatLoad } from "./chatLoadPolicy";

describe("chat load policy", () => {
  it("never loads the chat bundle on scroll or pointer movement", () => {
    expect(CHAT_LOAD_EVENTS).not.toContain("scroll");
    expect(CHAT_LOAD_EVENTS).not.toContain("pointermove");
    expect([...CHAT_LOAD_EVENTS]).toEqual(["pointerdown", "touchstart", "keydown"]);
  });

  it("defers the load to browser idle time, bounded by a timeout", () => {
    const cb = vi.fn();
    const requestIdleCallback = vi.fn(() => 7);
    const cancelIdleCallback = vi.fn();
    const win = { requestIdleCallback, cancelIdleCallback } as unknown as Window;

    const cancel = scheduleChatLoad(cb, win);

    expect(cb).not.toHaveBeenCalled();
    expect(requestIdleCallback).toHaveBeenCalledWith(cb, { timeout: CHAT_LOAD_IDLE_TIMEOUT_MS });
    cancel();
    expect(cancelIdleCallback).toHaveBeenCalledWith(7);
  });

  it("falls back to a short timer without requestIdleCallback", () => {
    vi.useFakeTimers();
    try {
      const cb = vi.fn();
      const win = {
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
      } as unknown as Window;

      scheduleChatLoad(cb, win);
      expect(cb).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(cb).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
