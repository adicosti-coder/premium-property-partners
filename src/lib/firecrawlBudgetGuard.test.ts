import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  classifyFirecrawlReserveRefusal,
  firecrawlEffectiveDailyLimit,
  FIRECRAWL_PHONE_RECOVERY_DAILY_RESERVE,
  FIRECRAWL_PHONE_RECOVERY_RESERVE_RELEASE_HOUR,
} from "../../supabase/functions/_shared/firecrawlBalance";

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

// 20 Dec 2026: collection consumed the shared 160-credit daily cap before the
// phone-recovery batches (16:15 batch: 8 tried, 0 recovered). Adrian chose a
// reserved slice for phone recovery ahead of collection.
describe("Firecrawl daily slice reserved for phone recovery", () => {
  const now = new Date("2026-12-20T10:00:00.000Z");
  const today = "2026-12-20";

  it("collection is capped below the reserve until the release hour", () => {
    expect(FIRECRAWL_PHONE_RECOVERY_DAILY_RESERVE).toBe(60);
    expect(firecrawlEffectiveDailyLimit(160, "other", 12)).toBe(100);
    expect(firecrawlEffectiveDailyLimit(160, "phone_recovery", 12)).toBe(160);
    expect(
      firecrawlEffectiveDailyLimit(160, "other", FIRECRAWL_PHONE_RECOVERY_RESERVE_RELEASE_HOUR),
    ).toBe(160);
    expect(firecrawlEffectiveDailyLimit(40, "other", 12)).toBe(0);
  });

  it("a collection refusal inside the reserve names the reserved slice", () => {
    const refusal = classifyFirecrawlReserveRefusal(
      { paused_until: null, credits_used: 1420, credit_limit: 5000, day: today, day_used: 98, daily_limit: 160 },
      5,
      now,
      today,
      "other",
      12,
    );
    expect(refusal.kind).toBe("daily_reserve");
    expect(refusal.message).toContain("rezervată recuperării telefoanelor");
    expect(refusal.message).toContain("nu e 402 de la furnizor și nu e cota lunară");
  });

  it("phone recovery itself is refused only by the full daily cap", () => {
    const usage = { paused_until: null, credits_used: 1420, credit_limit: 5000, day: today, day_used: 156, daily_limit: 160 };
    expect(classifyFirecrawlReserveRefusal(usage, 5, now, today, "phone_recovery", 12).kind).toBe("daily_cap");
    expect(
      classifyFirecrawlReserveRefusal({ ...usage, day_used: 120 }, 5, now, today, "phone_recovery", 12).kind,
    ).toBe("unknown");
  });

  it("after the release hour collection sees the full cap again", () => {
    const refusal = classifyFirecrawlReserveRefusal(
      { paused_until: null, credits_used: 1420, credit_limit: 5000, day: today, day_used: 120, daily_limit: 160 },
      5,
      now,
      today,
      "other",
      FIRECRAWL_PHONE_RECOVERY_RESERVE_RELEASE_HOUR,
    );
    expect(refusal.kind).toBe("unknown");
  });

  it("phone-recovery functions spend as phone_recovery, the RPC enforces the slice", () => {
    const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8");
    for (const fn of ["prospect-listings-fetch-phone", "prospect-recover-phone"]) {
      expect(read("supabase", "functions", fn, "index.ts")).toContain('purpose: "phone_recovery"');
    }
    expect(read("supabase", "functions", "_shared", "firecrawlBudget.ts")).toContain("_purpose: purpose");
    const migration = read(
      "supabase", "migrations", "20261220200000_felie-firecrawl-recuperare-telefoane.sql",
    );
    expect(migration).toContain("_purpose text DEFAULT 'other'");
    expect(migration).toContain("daily_limit - 60");
    expect(migration).toContain(">= 21");
    expect(migration).toContain("DROP FUNCTION IF EXISTS public.firecrawl_reserve_credits(integer)");
  });
});
