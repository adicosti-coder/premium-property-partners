import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă PDF calculator (Adrian, 19 dec 2026): PDF-urile poartă plafonul
 * 9,4% cu nota explicativă și definiția unică a lui „net” (impozit
 * ilustrativ 7% inclus, numit), cu virgulă zecimală în română.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("calculator PDFs carry cap note and unique net definition", () => {
  it("yield report PDF", () => {
    const s = read("src/utils/exportYieldReportPdf.ts");
    expect(s).toContain('yieldCapNote("short", "ro")');
    expect(s).toContain("impozitul ilustrativ 7%");
    expect(s).toContain("6,5–9,4% net/an");
    expect(s).not.toContain("impozitele personale");
    expect(s).not.toContain("personal taxes");
  });
  it("calculator report PDF", () => {
    const s = read("src/utils/exportCalculatorReportPdf.ts");
    expect(s).toContain('yieldCapNote("standard", input.language)');
    expect(s).toContain("impozitul ilustrativ 7%");
    expect(s).not.toContain("media istorică");
    expect(s).not.toContain("historical portfolio average");
  });
});
