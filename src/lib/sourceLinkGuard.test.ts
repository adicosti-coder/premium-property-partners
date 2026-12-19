import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Gardă (Adrian, 2026-12-19: „Nu am link de anunț”): linkul către anunțul
// original era salvat, dar randat ca badge mic cu doar numele portalului,
// nerecunoscut ca link. SourceLink spune explicit „Vezi anunțul original”
// cu țintă de atingere lizibilă, iar titlul cardului de triere e clicabil.
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("Linkul anunțului original e vizibil în Admin (2026-12-19)", () => {
  it("SourceLink etichetează explicit linkul, nu doar domeniul", () => {
    const text = read("src/components/admin/shared/SourceLink.tsx");
    expect(text).toContain("Vezi anunțul original · {label}");
    expect(text).toContain("min-h-8");
    expect(text).toContain('target="_blank"');
    expect(text).toContain("Fără link");
  });

  it("titlul cardului de triere și al variantei deschid anunțul original", () => {
    const text = read("src/components/admin/ScrapedListingsTriage.tsx");
    expect(text).toContain("href={l.source_url}");
    expect(text).toContain("href={m.source_url}");
    expect(text).toContain("<SourceLink url={l.source_url}");
  });
});
