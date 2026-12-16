import { describe, expect, it } from "vitest";
import {
  circuitIsOpen,
  isMakeTerminalStatus,
  MAKE_CIRCUIT_WINDOW_MS,
} from "./makeRelayPolicy.ts";

describe("makeRelayPolicy", () => {
  it("410 și 404 sunt terminale, restul nu", () => {
    expect(isMakeTerminalStatus(410)).toBe(true);
    expect(isMakeTerminalStatus(404)).toBe(true);
    expect(isMakeTerminalStatus(500)).toBe(false);
    expect(isMakeTerminalStatus(429)).toBe(false);
    expect(isMakeTerminalStatus(undefined)).toBe(false);
  });

  it("circuitul e deschis 24h după o defecțiune terminală", () => {
    const now = Date.parse("2026-12-16T20:00:00Z");
    expect(circuitIsOpen("2026-12-16T19:00:00Z", now)).toBe(true);
    expect(circuitIsOpen(new Date(now - MAKE_CIRCUIT_WINDOW_MS - 1).toISOString(), now)).toBe(false);
    expect(circuitIsOpen(null, now)).toBe(false);
    expect(circuitIsOpen("nu-e-data", now)).toBe(false);
  });
});
