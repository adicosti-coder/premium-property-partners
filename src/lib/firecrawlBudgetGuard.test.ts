import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { classifyFirecrawlReserveRefusal } from "../../supabase/functions/_shared/firecrawlBalance";

// 20 Dec 2026: phone recovery batches failed with the note "Firecrawl este pe
// pauză (402 azi) sau cota lunară a fost atinsă", but neither was true — the
// internal daily cap (156/160) refused the estimated 5-credit stealth call,
// with monthly balance 3,580/5,000 and paused_until null. The note must name
// the real cause so diagnosis is not sent the wrong way again.
describe("Firecrawl reserve refusal note", () => {
  const now = new Date("2026-12-20T16:15:00.000Z");
  const today = "2026-12-20";

  it("daily cap is named as the internal daily cap, not 402 or monthly quota", () => {
    const refusal = classifyFirecrawlReserveRefusal(
      { paused_until: null, credits_used: 1420, credit_limit: 5000, day: today, day_used: 156, daily_limit: 160 },
      5,
      now,
      today,
    );
    expect(refusal.kind).toBe("daily_cap");
    expect(refusal.message).toContain("Plafonul zilnic intern Firecrawl");
    expect(refusal.message).toContain("156/160");
    expect(refusal.message).toContain("nu e 402 de la furnizor și nu e cota lunară");
  });

  it("a genuine provider 402 pause is named as such", () => {
    const refusal = classifyFirecrawlReserveRefusal(
      { paused_until: "2026-12-20T22:00:00.000Z", credits_used: 1420, credit_limit: 5000, day: today, day_used: 10, daily_limit: 160 },
      5,
      now,
      today,
    );
    expect(refusal.kind).toBe("paused_402");
    expect(refusal.message).toContain("402 real de la furnizor");
  });

  it("monthly cap is named as the monthly quota", () => {
    const refusal = classifyFirecrawlReserveRefusal(
      { paused_until: null, credits_used: 4998, credit_limit: 5000, day: today, day_used: 10, daily_limit: 160 },
      5,
      now,
      today,
    );
    expect(refusal.kind).toBe("monthly_cap");
    expect(refusal.message).toContain("Cota lunară Firecrawl");
    expect(refusal.message).toContain("4998/5000");
  });

  it("unreadable or inconclusive usage stays honestly unknown", () => {
    expect(classifyFirecrawlReserveRefusal(null, 5, now, today).kind).toBe("unknown");
    const refusal = classifyFirecrawlReserveRefusal(
      { paused_until: null, credits_used: 100, credit_limit: 5000, day: today, day_used: 10, daily_limit: 160 },
      5,
      now,
      today,
    );
    expect(refusal.kind).toBe("unknown");
    expect(refusal.message).not.toContain("402");
  });

  it("a stale day counter does not blame today's daily cap", () => {
    const refusal = classifyFirecrawlReserveRefusal(
      { paused_until: null, credits_used: 100, credit_limit: 5000, day: "2026-12-19", day_used: 160, daily_limit: 160 },
      5,
      now,
      today,
    );
    expect(refusal.kind).toBe("unknown");
  });

  it("the misleading conflated note never returns to firecrawlBudget", () => {
    const source = readFileSync(
      join(process.cwd(), "supabase", "functions", "_shared", "firecrawlBudget.ts"),
      "utf8",
    );
    expect(source).not.toContain("este pe pauză (402 azi) sau cota lunară");
    expect(source).toContain("classifyFirecrawlReserveRefusal");
    expect(source).toContain("reason_kind");
  });
});
