import { describe, expect, it } from "vitest";
import {
  indexingAlertKey, indexingBreakdown, indexingCause, isSnapshotStale,
} from "../../supabase/functions/_shared/seoAlertBreakdown";
import { buildRemediationPlan } from "./seoAlertRemediation";

describe("SEO alert cause breakdown", () => {
  it("separates soft 404 and noindex, the causes Search Console reported", () => {
    expect(indexingCause("Soft 404")).toBe("soft_404");
    expect(indexingCause("Excluded by 'noindex' tag")).toBe("noindex");
    expect(indexingCause("Crawled - currently not indexed")).toBe("crawled_not_indexed");
    expect(indexingCause("Discovered - currently not indexed")).toBe("discovered_not_indexed");
    expect(indexingCause("Page with redirect")).toBe("redirect");
    expect(indexingCause(undefined)).toBe("other");
  });

  it("counts and sorts causes, with a stable alert key across snapshots", () => {
    const a = indexingBreakdown([
      { coverageState: "Soft 404" }, { coverageState: "Soft 404" },
      { coverageState: "Excluded by 'noindex' tag" },
    ]);
    expect(a).toEqual([
      { cause: "soft_404", label: "Soft 404", count: 2 },
      { cause: "noindex", label: "Excluse prin noindex", count: 1 },
    ]);
    expect(indexingAlertKey(a)).toBe("indexing:soft_404=2,noindex=1");
  });

  it("flags missing or older-than-48h snapshots as stale", () => {
    const now = Date.parse("2026-12-16T09:00:00Z");
    expect(isSnapshotStale(null, now)).toBe(true);
    expect(isSnapshotStale("2026-12-15T09:00:00Z", now)).toBe(false);
    expect(isSnapshotStale("2026-12-13T09:00:00Z", now)).toBe(true);
  });

  it("gives cause-specific remediation instead of a generic list", () => {
    const plan = buildRemediationPlan({
      alert_type: "indexing", alert_key: "indexing:soft_404=2,noindex=1",
      title: "3 pagini neindexate", severity: "error",
      details: {
        issues_count: 3, checked_pages: 50,
        breakdown: [
          { cause: "soft_404", label: "Soft 404", count: 2 },
          { cause: "noindex", label: "Excluse prin noindex", count: 1 },
        ],
      },
    });
    expect(plan.summary).toContain("Soft 404: 2");
    expect(plan.steps.join(" ")).toContain("404 real");
    expect(plan.steps.join(" ")).toContain("noindex e intenționat");
  });
});
