import { afterEach, describe, expect, it, vi } from "vitest";
import { logLanguageViolation } from "../../supabase/functions/_shared/voiceLanguageDiagnostics";

afterEach(() => vi.restoreAllMocks());

describe("private voice language diagnostics", () => {
  it("stores event metadata without any model reply or console session identifier", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const insert = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn().mockReturnValue({ insert });
    await logLanguageViolation({ from }, "private-session", 3, "english_in_turn");
    expect(from).toHaveBeenCalledWith("voice_agent_language_violations");
    expect(insert).toHaveBeenCalledWith({ session_id: "private-session", turn: 3, raw_reply: null, reason: "english_in_turn" });
    expect(warn.mock.calls.flat().join(" ")).not.toContain("private-session");
  });

  it("never logs a private database error on returned or thrown failures", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secret = "Caller name, private message, caller@example.com";
    for (const insert of [vi.fn().mockResolvedValue({ error: { message: secret } }), vi.fn().mockRejectedValue(new Error(secret))]) {
      await logLanguageViolation({ from: () => ({ insert }) }, null, 0, "language_test");
    }
    expect(warn.mock.calls.flat().join(" ")).not.toContain(secret);
    expect(warn).toHaveBeenCalledWith("[lang-guard] could not persist violation");
  });

  it("drops runtime-injected reasons and invalid turns", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const insert = vi.fn().mockResolvedValue({ error: null });
    await logLanguageViolation({ from: () => ({ insert }) }, null, NaN, "private caller text" as any);
    expect(insert).toHaveBeenCalledWith({ session_id: null, turn: 0, raw_reply: null, reason: "language_violation" });
    expect(warn.mock.calls.flat().join(" ")).not.toContain("private caller text");
  });
});