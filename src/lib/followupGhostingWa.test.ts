import { describe, expect, it } from "vitest";
import {
  latestWaReplyFor, queueDecisionFor, whatsappWindowOpen,
} from "../../supabase/functions/_shared/followupGhostingWa";

const phone = "+40724111111";
const reply = (content: string, at = "2026-12-18T10:00:00Z", p = phone) => ({
  phone_normalized: p, content, created_at: at,
});
// 10:00 UTC = 12:00 ora României (fereastră deschisă); 18:00 UTC = 20:00 (închisă).
const inWindow = new Date("2026-12-18T10:00:00Z");
const outWindow = new Date("2026-12-18T18:00:00Z");
const prospect = {
  seller_type: "privat", lead_score: 80, agency_suspicion_score: 10,
  do_not_call: false, is_active: true,
};

describe("followupGhostingWa", () => {
  it("ultimul răspuns contează: refuzul recent anulează interesul vechi", () => {
    const replies = [
      reply("DA, publicați gratuit", "2026-12-18T09:00:00Z"),
      reply("Nu doresc", "2026-12-18T11:00:00Z"),
    ];
    expect(latestWaReplyFor(phone, replies).state).toBe("refuz");
    const d = queueDecisionFor(phone, replies, { hasDialog: true, prospect, now: inWindow });
    expect(d.action).toBe("blocked_refusal");
  });

  it("refuzul scris scoate din cozi și blochează trimiterea", () => {
    const d = queueDecisionFor(phone, [reply("Nu sunt interesat, mulțumesc")], { now: inWindow });
    expect(d.action).toBe("blocked_refusal");
    expect(d.label).toContain("blocat");
  });

  it("interesul cu dialog existent mută la voce", () => {
    for (const text of ["DA, publicați gratuit", "Am o întrebare", "Bună ziua, cât durează?"]) {
      const d = queueDecisionFor(phone, [reply(text)], { hasDialog: true, prospect, now: inWindow });
      expect(d.action).toBe("voice");
    }
  });

  it("interesul fără dialog rămâne pe WhatsApp", () => {
    const d = queueDecisionFor(phone, [reply("Am o întrebare")], { hasDialog: false, now: inWindow });
    expect(d.action).toBe("whatsapp");
  });

  it("interesul cu suspiciune agenție 85+ nu mută la voce", () => {
    const d = queueDecisionFor(phone, [reply("DA, publicați gratuit")], {
      hasDialog: true,
      prospect: { ...prospect, agency_suspicion_score: 90 },
      now: inWindow,
    });
    expect(d.action).toBe("whatsapp");
  });

  it("tăcerea rămâne pe WhatsApp în fereastra 09:00–19:00", () => {
    expect(queueDecisionFor(phone, [], { now: inWindow }).action).toBe("whatsapp");
    expect(queueDecisionFor(phone, [], { now: outWindow }).action).toBe("whatsapp_window_closed");
    expect(whatsappWindowOpen(inWindow)).toBe(true);
    expect(whatsappWindowOpen(outWindow)).toBe(false);
  });

  it("răspunsul altui număr nu contează", () => {
    const d = queueDecisionFor(phone, [reply("Nu doresc", "2026-12-18T10:00:00Z", "+40724999999")], { now: inWindow });
    expect(d.action).toBe("whatsapp");
    expect(d.state).toBe("tacere");
  });
});
