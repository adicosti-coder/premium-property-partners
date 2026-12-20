import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ENRICHMENT_FRESH_WINDOW_DAYS,
  ENRICHMENT_MAX_ATTEMPTS,
  ENRICHMENT_STUCK_PROCESSING_MINUTES,
  ENRICHMENT_RUN_BUDGET_MS,
  enrichmentDecision,
  enrichmentRunHasBudget,
  rankEnrichmentCandidates,
} from "../../supabase/functions/_shared/enrichmentQueuePolicy";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const NOW = Date.parse("2026-12-19T18:00:00Z");
const daysAgo = (days: number) =>
  new Date(NOW - days * 86_400_000).toISOString();
const minutesAgo = (minutes: number) =>
  new Date(NOW - minutes * 60_000).toISOString();

describe("enrichment queue policy (diagnostic 19 dec 2026 seara)", () => {
  it("constants match the approved windows and caps", () => {
    expect(ENRICHMENT_MAX_ATTEMPTS).toBe(3);
    expect(ENRICHMENT_STUCK_PROCESSING_MINUTES).toBe(30);
    expect(ENRICHMENT_FRESH_WINDOW_DAYS).toBe(30);
  });

  it("known agencies never consume enrichment, threshold 85 unchanged", () => {
    expect(
      enrichmentDecision({ id: "a", seller_type: "agentie" }, NOW),
    ).toEqual({ eligible: false, retry: false, reason: "known_agency" });
    expect(
      enrichmentDecision({ id: "b", agency_suspicion_score: 85 }, NOW).reason,
    ).toBe("known_agency");
    expect(
      enrichmentDecision({ id: "c", agency_suspicion_score: 84 }, NOW),
    ).toEqual({ eligible: true, retry: false, reason: "pending" });
  });

  it("failed retries only when due and below the attempts cap", () => {
    const base = { id: "f", enrichment_status: "failed" };
    expect(
      enrichmentDecision(
        { ...base, enrichment_attempts: 1, enrichment_next_retry_at: minutesAgo(5) },
        NOW,
      ),
    ).toEqual({ eligible: true, retry: true, reason: "failed_due" });
    expect(
      enrichmentDecision(
        {
          ...base,
          enrichment_attempts: 1,
          enrichment_next_retry_at: new Date(NOW + 60_000).toISOString(),
        },
        NOW,
      ).reason,
    ).toBe("retry_not_due");
    expect(
      enrichmentDecision({ ...base, enrichment_attempts: 3 }, NOW).reason,
    ).toBe("attempts_exhausted");
  });

  it("stuck processing is retried, fresh processing is left alone", () => {
    const base = { id: "p", enrichment_status: "processing" };
    expect(
      enrichmentDecision(
        { ...base, enrichment_attempts: 1, updated_at: minutesAgo(31) },
        NOW,
      ),
    ).toEqual({ eligible: true, retry: true, reason: "stuck_processing" });
    expect(
      enrichmentDecision(
        { ...base, enrichment_attempts: 1, updated_at: minutesAgo(5) },
        NOW,
      ).reason,
    ).toBe("processing");
    expect(
      enrichmentDecision(
        { ...base, enrichment_attempts: 3, updated_at: minutesAgo(90) },
        NOW,
      ).reason,
    ).toBe("attempts_exhausted");
    expect(
      enrichmentDecision({ id: "d", enrichment_status: "done" }, NOW).reason,
    ).toBe("done");
  });

  it("contactable owners rank first, fresh before old, oldest first on ties", () => {
    const complete = { price: 100_000, size: 55, rooms: 2 };
    const rows = [
      { id: "incomplete", created_at: daysAgo(1) },
      { id: "complete", ...complete, created_at: daysAgo(1) },
      {
        id: "classified",
        ...complete,
        agency_suspicion_score: 20,
        created_at: daysAgo(1),
      },
      {
        id: "eligible",
        ...complete,
        seller_type: "privat",
        phone_normalized: "+40700000000",
        lead_score: 82,
        created_at: daysAgo(2),
      },
    ];
    expect(rankEnrichmentCandidates(rows, 4, NOW).map((r) => r.id)).toEqual([
      "eligible",
      "classified",
      "complete",
      "incomplete",
    ]);

    const tied = [
      { id: "newer", ...complete, created_at: daysAgo(1) },
      { id: "older", ...complete, created_at: daysAgo(10) },
      { id: "ancient", ...complete, created_at: daysAgo(200) },
    ];
    // Fereastra de 30 de zile înaintea restanței vechi, cele mai vechi
    // întâi în interiorul ferestrei.
    expect(rankEnrichmentCandidates(tied, 3, NOW).map((r) => r.id)).toEqual([
      "older",
      "newer",
      "ancient",
    ]);
    expect(rankEnrichmentCandidates(tied, 0, NOW)).toEqual([]);
  });

  it("at least a third of the batch is reserved for due retries", () => {
    const complete = { price: 100_000, size: 55, rooms: 2 };
    const pending = Array.from({ length: 10 }, (_, i) => ({
      id: `pending${i}`,
      ...complete,
      seller_type: "privat",
      phone_normalized: "+40700000000",
      lead_score: 90,
      created_at: daysAgo(1),
    }));
    const retries = [
      {
        id: "failed1",
        enrichment_status: "failed",
        enrichment_attempts: 1,
        enrichment_next_retry_at: minutesAgo(10),
        created_at: daysAgo(60),
      },
      {
        id: "stuck1",
        enrichment_status: "processing",
        enrichment_attempts: 1,
        updated_at: minutesAgo(90),
        created_at: daysAgo(60),
      },
    ];
    const selected = rankEnrichmentCandidates([...pending, ...retries], 6, NOW);
    expect(selected).toHaveLength(6);
    expect(selected.map((r) => r.id)).toContain("failed1");
    expect(selected.map((r) => r.id)).toContain("stuck1");
  });

  it("the worker uses the shared policy, timeout and honest report", () => {
    const worker = read("supabase/functions/enrichment-backlog-worker/index.ts");
    expect(worker).toContain("rankEnrichmentCandidates");
    expect(worker).toContain("enrichmentDecision");
    expect(worker).toContain("requireInternalOrAdmin");
    expect(worker).toContain("AbortSignal.timeout(90_000)");
    expect(worker).toContain("skipped_known_agencies");
    expect(worker).toContain("selected_by_status");
    // Restanța nu se mai citește cele mai noi întâi.
    expect(worker).not.toContain("ascending: false");
  });

  it("run budget stops starting new candidates, leaving them pending", () => {
    expect(ENRICHMENT_RUN_BUDGET_MS).toBe(100_000);
    expect(enrichmentRunHasBudget(NOW, NOW + 99_999)).toBe(true);
    expect(enrichmentRunHasBudget(NOW, NOW + 100_000)).toBe(false);
  });

  it("worker does not filter by prospect_type (diagnostic 20 dec 2026)", () => {
    const worker = read("supabase/functions/enrichment-backlog-worker/index.ts");
    // Pending-urile active erau toate prospect_type='necunoscut'; filtrul
    // 'proprietar' făcea fiecare rulare cron să aleagă 0 candidați.
    expect(worker).not.toContain('.eq("prospect_type"');
    expect(worker).toContain("enrichmentRunHasBudget");
    expect(worker).toContain("deferred_budget");
    expect(worker).toContain("eligible_candidates");
  });
});
