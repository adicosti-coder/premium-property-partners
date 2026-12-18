import { describe, expect, it } from "vitest";
import {
  POST_CALL_WHATSAPP_HINT,
  POST_CALL_WHATSAPP_LABEL,
  postCallWhatsAppDecision,
} from "../../supabase/functions/_shared/postCallNotifyPolicy";

describe("postCallNotifyPolicy", () => {
  it("trimite doar la comutator pornit explicit", () => {
    expect(postCallWhatsAppDecision(true)).toEqual({ send: true, reason: "enabled" });
  });

  it("comutatorul oprit nu trimite", () => {
    expect(postCallWhatsAppDecision(false)).toEqual({ send: false, reason: "disabled" });
  });

  it("setările lipsă nu mai trimit spre webhook-ul mort", () => {
    expect(postCallWhatsAppDecision(null).send).toBe(false);
    expect(postCallWhatsAppDecision(undefined).send).toBe(false);
  });

  it("eticheta spune cinstit că e inactiv până la reactivarea Make", () => {
    expect(POST_CALL_WHATSAPP_LABEL).toContain("inactiv până la reactivarea scenariilor Make");
    expect(POST_CALL_WHATSAPP_HINT).toContain("oprite din octombrie 2026");
    expect(POST_CALL_WHATSAPP_HINT).toContain("Vine pe email");
  });
});
