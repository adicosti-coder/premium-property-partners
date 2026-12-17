import { afterEach, describe, expect, it, vi } from "vitest";
import {
  circuitIsOpen,
  isMakeTerminalStatus,
  MAKE_CIRCUIT_WINDOW_MS,
  makeRelayDlqLastStatus,
} from "./makeRelayPolicy.ts";

describe("makeRelayPolicy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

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

  it("blocările circuitului nu se confundă cu un nou răspuns terminal Make", () => {
    expect(makeRelayDlqLastStatus(410, true)).toBeNull();
    expect(makeRelayDlqLastStatus(404, true)).toBeNull();
    expect(makeRelayDlqLastStatus(410)).toBe(410);
    expect(makeRelayDlqLastStatus(404)).toBe(404);
    expect(makeRelayDlqLastStatus(500)).toBe(500);
    expect(makeRelayDlqLastStatus(undefined)).toBeNull();
  });

  it("un eveniment oprit de circuit nu primește un 410 fictiv în DLQ", async () => {
    vi.resetModules();
    vi.stubGlobal("Deno", {
      env: { get: (key: string) => key === "MAKE_ACTIVE_WEBHOOK_URL" ? "https://make.example/hook" : undefined },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const insert = vi.fn().mockResolvedValue({ data: null, error: null });
    const supabase = {
      from: (table: string) => {
        const query: any = {
          select: () => query,
          eq: () => query,
          in: () => query,
          is: () => query,
          gte: () => query,
          order: () => query,
          limit: () => Promise.resolve({
            data: table === "make_relay_dlq"
              ? [{ created_at: new Date().toISOString(), last_status: 410 }]
              : [{ id: "anomalie-existenta" }],
          }),
          insert,
        };
        return query;
      },
    };
    const { relayToMake } = await import("./makeRelay.ts");

    const result = await relayToMake("test_event", {}, supabase);

    expect(result.skipped).toBe("circuit_open");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      status: "failed",
      last_status: null,
      last_error: expect.stringContaining("circuit_open"),
    }));
  });
});
