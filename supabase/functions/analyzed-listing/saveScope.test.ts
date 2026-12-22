import { describe, expect, it } from "vitest";
import { isServiceCaller, resolveSaveScope } from "./saveScope";

describe("analyzed-listing save scope", () => {
  it("never lets a visitor link a private listing or claim the WhatsApp channel", () => {
    expect(resolveSaveScope(false, "whatsapp")).toEqual({ channel: "web", linkProspect: false });
    expect(resolveSaveScope(false, undefined)).toEqual({ channel: "web", linkProspect: false });
  });

  it("keeps the link and channel for our own server", () => {
    expect(resolveSaveScope(true, "whatsapp")).toEqual({ channel: "whatsapp", linkProspect: true });
    expect(resolveSaveScope(true, "other")).toEqual({ channel: "web", linkProspect: true });
  });

  it("recognises only the exact server key", () => {
    expect(isServiceCaller("Bearer server-key", "server-key")).toBe(true);
    expect(isServiceCaller("Bearer public-key", "server-key")).toBe(false);
    expect(isServiceCaller(null, "server-key")).toBe(false);
    expect(isServiceCaller("Bearer ", "")).toBe(false);
  });
});
