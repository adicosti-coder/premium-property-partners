import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AI_QUOTA_ERROR,
  aiQuotaNextRetryAt,
  ENRICHMENT_FRESH_WINDOW_DAYS,
  ENRICHMENT_QUOTA_MAX_ATTEMPTS,
  ENRICHMENT_QUOTA_RETRY_MINUTES,
  isAiQuotaError,
  ENRICHMENT_MAX_ATTEMPTS,
  ENRICHMENT_STUCK_PROCESSING_MINUTES,
  ENRICHMENT_RUN_BUDGET_MS,
  enrichmentDecision,
  enrichmentRunHasBudget,
  rankEnrichmentCandidates,
} from "../../supabase/functions/_shared/enrichmentQueuePolicy";
import {
  ENRICHMENT_AI_DESCRIPTION_MAX_CHARS,
  ENRICHMENT_IMAGE_BUDGET_MS,
  ENRICHMENT_MAX_IMAGES,
  ENRICHMENT_MAX_IMAGE_BYTES,
  ENRICHMENT_MAX_IMAGE_PIXELS,
  enrichmentImageBudgetExceeded,
  imageDimensionsFromHeader,
  shouldProcessEnrichmentImage,
  truncateDescriptionForAi,
} from "../../supabase/functions/_shared/enrichmentImagePolicy";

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

  it("AI quota exhaustion queues a free retry, never done, capped", () => {
    // Decizie Adrian 22 dec 2026: coadă gratuită după resetarea cotei,
    // fără rută plătită. Plafon separat, backoff de 6 ore.
    expect(ENRICHMENT_QUOTA_RETRY_MINUTES).toBe(360);
    expect(ENRICHMENT_QUOTA_MAX_ATTEMPTS).toBe(12);
    expect(isAiQuotaError(429, "")).toBe(true);
    expect(isAiQuotaError(402, "billing_not_configured")).toBe(true);
    expect(isAiQuotaError(500, "boom")).toBe(false);
    expect(aiQuotaNextRetryAt(1, NOW)).toBe(
      new Date(NOW + 360 * 60_000).toISOString(),
    );
    expect(aiQuotaNextRetryAt(12, NOW)).toBeNull();
    const base = {
      id: "q",
      enrichment_status: "failed",
      enrichment_error: AI_QUOTA_ERROR,
    };
    // Peste plafonul normal de 3, dar sub cel de cotă: tot în coadă.
    expect(
      enrichmentDecision(
        { ...base, enrichment_attempts: 5, enrichment_next_retry_at: minutesAgo(1) },
        NOW,
      ),
    ).toEqual({ eligible: true, retry: true, reason: "failed_due" });
    expect(
      enrichmentDecision({ ...base, enrichment_attempts: 12 }, NOW).reason,
    ).toBe("attempts_exhausted");
    // Restanța veche „done” fără rescriere reintră în coadă.
    expect(
      enrichmentDecision(
        { id: "old", enrichment_status: "done", enrichment_error: "ai_rewrite_skipped", enrichment_attempts: 1 },
        NOW,
      ),
    ).toEqual({ eligible: true, retry: true, reason: "failed_due" });
    // Firul complet: enrich nu marchează done la cotă, workerul oprește
    // lotul, clasificarea amână cu 200 în loc să se auto-dezactiveze.
    const enrich = read("supabase/functions/enrich-prospect-listing/index.ts");
    expect(enrich).toContain("quota_exhausted");
    expect(enrich).toContain("AI_QUOTA_ERROR");
    const worker = read("supabase/functions/enrichment-backlog-worker/index.ts");
    expect(worker).toContain("quota_exhausted");
    const classify = read("supabase/functions/lead-auto-classify-agency/index.ts");
    expect(classify).toContain("ai_quota_or_billing");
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

describe("enrichment image weight policy (diagnostic 20 dec 2026)", () => {
  // Cele 2 anunțuri eșuate repetat cu WORKER_RESOURCE_LIMIT aveau lotul
  // plin de 6 poze; 83/91 dintre cele reușite aveau cel mult 2 poze.
  it("caps match the diagnosed weight, thresholds untouched", () => {
    expect(ENRICHMENT_MAX_IMAGES).toBe(6);
    expect(ENRICHMENT_MAX_IMAGE_BYTES).toBe(12 * 1024 * 1024);
    expect(ENRICHMENT_MAX_IMAGE_PIXELS).toBe(12_000_000);
    expect(ENRICHMENT_IMAGE_BUDGET_MS).toBe(60_000);
    expect(ENRICHMENT_AI_DESCRIPTION_MAX_CHARS).toBe(3_000);
  });

  it("reads JPEG and PNG dimensions from the header, without decoding", () => {
    // JPEG minim: SOI + segment APP0 + SOF0 2048x1536 (poza Storia eșuată).
    const jpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
      0xff, 0xc0, 0x00, 0x11, 0x08, 0x06, 0x00, 0x08, 0x00, 0x03,
      0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    ]);
    expect(imageDimensionsFromHeader(jpeg)).toEqual({
      width: 2048,
      height: 1536,
    });
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.set([0x00, 0x00, 0x00, 0x0d], 8);
    png.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
    png.set([0x00, 0x00, 0x07, 0xd0], 16); // 2000
    png.set([0x00, 0x00, 0x05, 0xdc], 20); // 1500
    expect(imageDimensionsFromHeader(png)).toEqual({
      width: 2000,
      height: 1500,
    });
    expect(imageDimensionsFromHeader(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(imageDimensionsFromHeader(new Uint8Array(0))).toBeNull();
  });

  it("oversized images stay on the original URL instead of decoding", () => {
    // Pozele reale ale anunțurilor eșuate trec plafoanele: greutatea era
    // dubla decodare/codare, nu dimensiunea lor.
    expect(
      shouldProcessEnrichmentImage(351_569, { width: 2048, height: 1536 }),
    ).toBe(true);
    expect(
      shouldProcessEnrichmentImage(79_412, { width: 1000, height: 750 }),
    ).toBe(true);
    expect(
      shouldProcessEnrichmentImage(2_000_000, { width: 6000, height: 4000 }),
    ).toBe(false);
    expect(
      shouldProcessEnrichmentImage(ENRICHMENT_MAX_IMAGE_BYTES + 1, null),
    ).toBe(false);
    expect(shouldProcessEnrichmentImage(0, null)).toBe(false);
    expect(shouldProcessEnrichmentImage(100_000, null)).toBe(true);
  });

  it("image budget leaves the rest on original URLs, listing still done", () => {
    expect(enrichmentImageBudgetExceeded(NOW, NOW + 59_999)).toBe(false);
    expect(enrichmentImageBudgetExceeded(NOW, NOW + 60_000)).toBe(true);
  });

  it("long descriptions are truncated for the AI prompt only", () => {
    const long = "cuvânt ".repeat(700).trim(); // ~4.900 de caractere
    const cut = truncateDescriptionForAi(long);
    expect(cut.length).toBeLessThanOrEqual(
      ENRICHMENT_AI_DESCRIPTION_MAX_CHARS,
    );
    expect(long.startsWith(cut)).toBe(true);
    expect(truncateDescriptionForAi("scurt")).toBe("scurt");
  });

  it("the enrich function decodes and encodes each image once", () => {
    const fn = read("supabase/functions/enrich-prospect-listing/index.ts");
    // O singură codare, direct WebP din imaginea decodată; forma veche
    // coda JPEG și decoda din nou prin toWebp, la fiecare poză.
    expect(fn).toContain("imageToWebp(img, 80)");
    expect(fn).not.toContain("toWebp(processed");
    expect(fn).not.toContain("img.contrast");
    expect(fn).not.toContain("img.saturation");
    // Fontul pentru watermark era descărcat deși overlay-ul e scos.
    expect(fn).not.toContain("FONT_URL");
    expect(fn).not.toContain("getFont");
    // Plafoane înainte de descărcare/decodare și buget de timp pe poze.
    expect(fn).toContain("shouldProcessEnrichmentImage");
    expect(fn).toContain("imageDimensionsFromHeader");
    expect(fn).toContain("enrichmentImageBudgetExceeded");
    expect(fn).toContain("truncateDescriptionForAi");
  });
});
