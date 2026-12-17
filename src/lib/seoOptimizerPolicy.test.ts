import { describe, expect, it } from "vitest";
import {
  SEO_OPTIMIZER_SECTION_ORDER,
  autopilotConfigOnLoad,
  autoLinkingAutoApplyOnLoad,
  classifySchemaVerdict,
  isSchemaValidationStale,
} from "./seoOptimizerPolicy";

describe("seoOptimizerPolicy", () => {
  it("ordinea secțiunilor pune deciziile întâi și automatizările la final", () => {
    expect(SEO_OPTIMIZER_SECTION_ORDER[0]).toBe("decizii");
    expect(SEO_OPTIMIZER_SECTION_ORDER.at(-1)).toBe("automatizari");
  });

  it("Auto-Pilotul nu repornește din localStorage", () => {
    const cfg = autopilotConfigOnLoad<{
      enabled: boolean;
      threshold: number;
      intervalMinutes: number;
      maxPerCycle: number;
    }>(
      { enabled: true, threshold: 90, intervalMinutes: 30, maxPerCycle: 19 },
      { enabled: false, threshold: 70, intervalMinutes: 30, maxPerCycle: 5 },
    );
    expect(cfg.enabled).toBe(false);
    expect(cfg.threshold).toBe(90);
    expect(cfg.maxPerCycle).toBe(19);
  });

  it("auto-apply linkuri nu pornește din setarea persistată", () => {
    expect(autoLinkingAutoApplyOnLoad(true)).toBe(false);
    expect(autoLinkingAutoApplyOnLoad(undefined)).toBe(false);
  });

  it("validarea veche de schemă e «de revalidat», nu invalid actual", () => {
    const now = new Date("2026-12-17T08:00:00Z").getTime();
    expect(classifySchemaVerdict("invalid", "2026-12-16T08:00:00Z", now)).toBe("invalid");
    expect(classifySchemaVerdict("invalid", "2026-11-01T08:00:00Z", now)).toBe("de-revalidat");
    expect(classifySchemaVerdict("valid", "2026-11-01T08:00:00Z", now)).toBe("altul");
    expect(isSchemaValidationStale(null, now)).toBe(true);
  });
});
