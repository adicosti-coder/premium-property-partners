import { describe, expect, it, vi } from "vitest";
import { checkTurnstile, turnstileRejection } from "./turnstileGate.ts";

const reply = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response) as unknown as typeof fetch;
const TOKEN = "token-1234567890";

describe("checkTurnstile", () => {
  it("rejects a missing token without calling Cloudflare", async () => {
    const f = reply({ success: true });
    expect(await checkTurnstile(undefined, "secret", f)).toBe("missing");
    expect(f).not.toHaveBeenCalled();
  });
  it("fails closed when the secret is not configured", async () => {
    expect(await checkTurnstile(TOKEN, "", reply({ success: true }))).toBe("unavailable");
  });
  it("accepts only an explicit success", async () => {
    expect(await checkTurnstile(TOKEN, "secret", reply({ success: true }))).toBe("ok");
    expect(await checkTurnstile(TOKEN, "secret", reply({ success: false }))).toBe("failed");
    expect(await checkTurnstile(TOKEN, "secret", reply({}, false))).toBe("unavailable");
  });
  it("maps rejections to 403 / 503", () => {
    expect(turnstileRejection("missing").status).toBe(403);
    expect(turnstileRejection("failed").status).toBe(403);
    expect(turnstileRejection("unavailable").status).toBe(503);
  });
});
