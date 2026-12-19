import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ANDREI_TRAINING_FALLBACK_MODEL,
  ANDREI_TRAINING_MODEL,
  TRAINING_RETRY_MAX_DELAY_MS,
  isTrainingRetryableStatus,
  trainingAttemptModels,
  trainingRetryDelayMs,
} from "../../supabase/functions/_shared/andreiTrainingAi";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const NOW = Date.parse("2026-12-19T21:41:00Z");

describe("re-antrenarea lui Andrei la limita Gemini gratuit (19 dec 2026 seara)", () => {
  it("doar 429 și 503 se reiau, restul eșuează imediat", () => {
    expect(isTrainingRetryableStatus(429)).toBe(true);
    expect(isTrainingRetryableStatus(503)).toBe(true);
    expect(isTrainingRetryableStatus(400)).toBe(false);
    expect(isTrainingRetryableStatus(401)).toBe(false);
    expect(isTrainingRetryableStatus(500)).toBe(false);
  });

  it("ordinea încercărilor: principal, reluare, rezerva lite, reluare", () => {
    expect(trainingAttemptModels()).toEqual([
      ANDREI_TRAINING_MODEL,
      ANDREI_TRAINING_MODEL,
      ANDREI_TRAINING_FALLBACK_MODEL,
      ANDREI_TRAINING_FALLBACK_MODEL,
    ]);
    // Rezerva e modelul lite gratuit, cu cotă separată, nu gateway Lovable.
    expect(ANDREI_TRAINING_FALLBACK_MODEL).toBe("gemini-3.1-flash-lite");
  });

  it("Retry-After e respectat, dar plafonat", () => {
    expect(trainingRetryDelayMs("5", 0, NOW)).toBe(5_000);
    expect(trainingRetryDelayMs("3600", 0, NOW)).toBe(TRAINING_RETRY_MAX_DELAY_MS);
    expect(
      trainingRetryDelayMs(new Date(NOW + 8_000).toUTCString(), 0, NOW),
    ).toBe(8_000);
    // Fără antet sau antet invalid: backoff scurt pe încercare.
    expect(trainingRetryDelayMs(null, 0, NOW)).toBe(2_000);
    expect(trainingRetryDelayMs(null, 1, NOW)).toBe(4_000);
    expect(trainingRetryDelayMs("invalid", 0, NOW)).toBe(2_000);
  });

  it("helperul rămâne pe Gemini direct gratuit, fără gateway Lovable", () => {
    const helper = read("supabase/functions/_shared/andreiTrainingAi.ts");
    expect(helper).toContain("generativelanguage.googleapis.com");
    expect(helper).toContain("retry-after");
    expect(helper).not.toContain("ai.gateway.lovable.dev");
    expect(helper).not.toContain("LOVABLE_API_KEY");
  });
});
