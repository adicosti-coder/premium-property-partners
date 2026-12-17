import { describe, expect, it } from "vitest";
import {
  canApplySeoChange,
  isAutomatedChangeType,
  isSeoAutoApplyEnabled,
  parseSeoAutoApplySetting,
} from "./seoAutoApplyGate";

function fakeSb(result: { data?: unknown; error?: unknown }) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => result,
        }),
      }),
    }),
  };
}

describe("parseSeoAutoApplySetting", () => {
  it("deschide poarta doar la enabled === true explicit", () => {
    expect(parseSeoAutoApplySetting({ enabled: true })).toBe(true);
  });

  it("rămâne închisă la orice altceva (fail-closed)", () => {
    for (const v of [
      { enabled: false },
      { enabled: "true" },
      { enabled: 1 },
      {},
      null,
      undefined,
      true,
      "enabled",
    ]) {
      expect(parseSeoAutoApplySetting(v)).toBe(false);
    }
  });
});

describe("isAutomatedChangeType", () => {
  it("tipurile automate cunoscute sunt automate", () => {
    for (const t of ["autopilot", "master_one_click", "priority_sequence", "retry_failed"]) {
      expect(isAutomatedChangeType(t)).toBe(true);
    }
  });

  it("doar priority_single e manual; necunoscutul e automat (fail-closed)", () => {
    expect(isAutomatedChangeType("priority_single")).toBe(false);
    expect(isAutomatedChangeType("premium_plus")).toBe(true);
    expect(isAutomatedChangeType(undefined)).toBe(true);
    expect(isAutomatedChangeType(null)).toBe(true);
  });
});

describe("isSeoAutoApplyEnabled", () => {
  it("citește flagul pornit", async () => {
    await expect(
      isSeoAutoApplyEnabled(fakeSb({ data: { value: { enabled: true } }, error: null })),
    ).resolves.toBe(true);
  });

  it("rând lipsă sau eroare înseamnă oprit", async () => {
    await expect(isSeoAutoApplyEnabled(fakeSb({ data: null, error: null }))).resolves.toBe(false);
    await expect(
      isSeoAutoApplyEnabled(fakeSb({ data: null, error: { message: "boom" } })),
    ).resolves.toBe(false);
    await expect(
      isSeoAutoApplyEnabled({
        from: () => {
          throw new Error("boom");
        },
      }),
    ).resolves.toBe(false);
  });
});

describe("canApplySeoChange", () => {
  const off = fakeSb({ data: { value: { enabled: false } }, error: null });
  const on = fakeSb({ data: { value: { enabled: true } }, error: null });

  it("fără aprobare manuală și fără flag: blocat", async () => {
    await expect(canApplySeoChange(off)).resolves.toBe(false);
    await expect(canApplySeoChange(off, { manualApproval: "true" })).resolves.toBe(false);
  });

  it("aprobarea manuală explicită trece chiar cu flagul oprit", async () => {
    await expect(canApplySeoChange(off, { manualApproval: true })).resolves.toBe(true);
  });

  it("flagul pornit deschide aplicările automate", async () => {
    await expect(canApplySeoChange(on)).resolves.toBe(true);
  });
});
