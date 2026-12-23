import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Gardă baleiere periodică (23 dec 2026): drenarea cozii reevalează bazinul
// eligibil, motivul respingerii se salvează per anunț, pragul de vechime e
// 30 de zile peste tot (nu 7 în trigger, nu 14 în dispatch).
const dispatch = readFileSync("supabase/functions/outreach-dispatch/index.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261223173000_owner_outreach_age_30.sql", "utf8",
);

describe("ownerOutreachSweepGuard", () => {
  it("drenarea baleiază bazinul și salvează motivul respingerii", () => {
    expect(dispatch).toContain("sweepEvaluation(pool ?? [])");
    expect(dispatch).toContain("sweepSkipNote(x.reason)");
    expect(dispatch).toContain("automationDayOpen");
    expect(dispatch).not.toContain("≤ 14 zile");
  });

  it("triggerul folosește regula aprobată de 30 de zile", () => {
    expect(migration).toContain("interval '30 days'");
    expect(migration).not.toContain("interval '7 days'");
  });
});
