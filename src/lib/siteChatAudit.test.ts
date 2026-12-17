import { describe, expect, it } from "vitest";
import {
  auditSiteChatConversation,
  chatbotErrorSignal,
  countLowRatings,
  siteChatSignalCodes,
  SITE_CHAT_AUDIT_RULES,
  toAuditMessages,
} from "../../supabase/functions/_shared/siteChatAudit";
import { andreiLessonGuard } from "../../supabase/functions/_shared/andreiLessons";

describe("audit chat site", () => {
  it("mapează rolurile site: vizitator inbound, Andrei și coleg outbound", () => {
    const mapped = toAuditMessages([
      { role: "user", content: "Bună" },
      { role: "assistant", content: "Bună ziua" },
      { role: "agent", content: "Sunt Adrian" },
      { role: "system", content: "intern" },
      { role: "tool", content: "{}" },
    ]);
    expect(mapped.map((m) => m.direction)).toEqual(["inbound", "outbound", "outbound"]);
  });

  it("semnalează răspuns comercial după refuz, inclusiv răspuns manual", () => {
    const f = auditSiteChatConversation([
      { role: "user", content: "Nu sunt interesată" },
      { role: "assistant", content: "Am înțeles. Nu vă mai contactăm." },
      { role: "agent", content: "Vreți o evaluare gratuită?" },
    ]);
    expect(f.filter((x) => x.code === "after_refusal")).toHaveLength(1);
  });

  it("semnalează comision 0%, promisiuni și zona cerută din nou", () => {
    const f = auditSiteChatConversation([
      { role: "user", content: "Apartamentul e în Lipovei" },
      { role: "assistant", content: "În ce zonă căutați? Avem deja cumpărători calificați, comision 0%." },
    ]);
    expect(f.map((x) => x.code)).toEqual(expect.arrayContaining(["repeated_zone", "invented_claim", "fee_conflict"]));
  });

  it("conversația curată nu produce semnale", () => {
    const f = auditSiteChatConversation([
      { role: "user", content: "Cât e comisionul de administrare?" },
      { role: "assistant", content: "Pachetele sunt 15–25% + TVA, după servicii." },
    ]);
    expect(f).toEqual([]);
  });

  it("notele mici se numără doar până la 2", () => {
    expect(countLowRatings([{ rating: 1 }, { rating: 2 }, { rating: 5 }, { rating: "x" }, {}])).toBe(2);
  });

  it("pragurile: o notă mică sau două erori nu generează propunere", () => {
    expect(siteChatSignalCodes({ low_rating: 1, chatbot_error: 2 })).toEqual([]);
    expect(siteChatSignalCodes({ low_rating: 2, chatbot_error: 3, fee_conflict: 1 }))
      .toEqual(expect.arrayContaining(["low_rating", "chatbot_error", "fee_conflict"]));
    expect(siteChatSignalCodes({})).toEqual([]);
  });

  it("erorile vechi, deja reparate, nu generează propunere", () => {
    // Cazul real din 17 dec 2026: 8 erori din 15–16 dec, cauze reparate
    // pe 16 dec, zero după — semnal inactiv la 17 dec seara.
    const now = Date.parse("2026-12-17T18:00:00Z");
    const stale = Array.from({ length: 8 }, (_, i) => ({
      occurred_at: new Date(Date.parse("2026-12-16T00:38:30Z") - i * 3600000).toISOString(),
    }));
    const signal = chatbotErrorSignal(stale, now);
    expect(signal.total).toBe(8);
    expect(signal.active).toBe(false);
  });

  it("erorile repetate și recente generează propunere", () => {
    const now = Date.parse("2026-12-17T18:00:00Z");
    const recent = [1, 5, 30].map((h) => ({
      occurred_at: new Date(now - h * 3600000).toISOString(),
    }));
    expect(chatbotErrorSignal(recent, now).active).toBe(true);
    expect(chatbotErrorSignal(recent.slice(0, 2), now).active).toBe(false);
    expect(chatbotErrorSignal([{ occurred_at: "nu-i dată" }, {}], now))
      .toEqual({ total: 0, latest: null, active: false });
  });

  it("toate lecțiile auditului trec garda lecțiilor aprobate", () => {
    for (const rule of Object.values(SITE_CHAT_AUDIT_RULES)) {
      expect(andreiLessonGuard(rule.lesson), rule.label).toBe(true);
    }
  });
});
