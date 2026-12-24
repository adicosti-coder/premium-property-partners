import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Gardă baleiere periodică (23 dec 2026): drenarea cozii reevalează bazinul
// eligibil, motivul respingerii se salvează per anunț, pragul de vechime e
// 30 de zile peste tot (nu 7 în trigger, nu 14 în dispatch).
const dispatch = readFileSync("supabase/functions/outreach-dispatch/index.ts", "utf8");
const automation = readFileSync(
  "supabase/functions/_shared/ownerOutreachAutomation.ts", "utf8",
);
const worker = readFileSync("supabase/functions/wa-outbound-queue-worker/index.ts", "utf8");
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

  it("anunțurile netrimisibile nu blochează baleierea proprietarilor mai noi", () => {
    // Netrimisibilele rămân cu outreach_status null și revin cele mai vechi
    // primele: limita de evaluare acoperă tot bazinul plauzibil, nu 30.
    expect(automation).toContain("OWNER_OUTREACH_SWEEP_LIMIT = 200");
    expect(dispatch).toContain(".limit(OWNER_OUTREACH_SWEEP_LIMIT)");
    // Respingerile din dispatch nu consumă capul zilnic de 10.
    expect(dispatch).toContain("if (sweep.sent_or_queued >= remaining) break;");
    expect(dispatch).not.toContain("ready.slice(0, remaining)");
  });

  it("deduplicarea pe număr oprește prim contactul repetat înainte de coadă și de Meta", () => {
    expect(dispatch).toContain("owner_first_contact_claims");
    expect(dispatch).toContain("firstContactDedupDecision({ claims, sentOrQueued })");
    expect(dispatch).toContain("deduplicat: prim contact deja trimis");
    expect(worker).toContain("phone_e164_once_ever");
    expect(worker).toContain("if (!firstContactDedup) sentQuery = sentQuery.gte");
  });

  it("triggerul folosește regula aprobată de 30 de zile", () => {
    expect(migration).toContain("interval '30 days'");
    expect(migration).not.toContain("interval '7 days'");
  });
});
