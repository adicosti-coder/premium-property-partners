import { describe, expect, it } from "vitest";
import {
  formatSurfaceSqm, maxPlausibleSurfaceSqm, plausibleSurfaceSqm, suspiciousSurface,
} from "../../supabase/functions/_shared/listingSurface";

describe("listingSurface guard (17 dec 2026)", () => {
  it("545 mp la 2 camere e suspect (54,5 cu virgula pierdută), 54,5 e plauzibil", () => {
    expect(suspiciousSurface(2, 545)).toContain("545 mp la 2 camere");
    expect(plausibleSurfaceSqm(2, 545)).toBeNull();
    expect(suspiciousSurface(2, 54.5)).toBeNull();
    expect(plausibleSurfaceSqm(2, 54.5)).toBe(54.5);
  });

  it("plafoanele cresc cu camerele; lipsa suprafeței nu e suspectă", () => {
    expect(maxPlausibleSurfaceSqm(1)).toBe(90);
    expect(maxPlausibleSurfaceSqm(2)).toBe(150);
    expect(suspiciousSurface(4, 240)).toBeNull();
    expect(suspiciousSurface(4, 545)).not.toBeNull();
    expect(suspiciousSurface(null, 545)).not.toBeNull();
    expect(suspiciousSurface(2, null)).toBeNull();
    expect(plausibleSurfaceSqm(2, null)).toBeNull();
    expect(suspiciousSurface(3, 18)).not.toBeNull();
  });

  it("formatarea e românească, cu virgulă", () => {
    expect(formatSurfaceSqm(54.5)).toBe("54,5 mp");
    expect(formatSurfaceSqm(55)).toBe("55 mp");
  });
});
