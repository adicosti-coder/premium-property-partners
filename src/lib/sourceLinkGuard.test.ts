import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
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

  it("varianta compactă păstrează eticheta explicită pentru tabele", () => {
    const text = read("src/components/admin/shared/SourceLink.tsx");
    expect(text).toContain("compact");
    expect(text).toContain('compact ? "Vezi anunțul original"');
  });

  it("nicio suprafață Admin nu mai arată sursa doar ca domeniu, platformă, iconiță sau etichetă vagă", () => {
    const aligned = [
      "ListingMarketAnalysesPanel.tsx",
      "InvestitiiPremiumManager.tsx",
      "property/columns/propertyColumns.tsx",
      "ProspectManager.tsx",
      "ProspectTriageQueue.tsx",
      "AggregatorRejectionLog.tsx",
      "PipelineReconciliationPanel.tsx",
      "PmLeadsPanel.tsx",
      "ProspectInjectionRejectionStats.tsx",
      "scraper/columns/scraperColumns.tsx",
      "ManualProspectingPanel.tsx",
      "KeywordRadarNewListings.tsx",
      "PropertyAnalysesPanel.tsx",
      "ProspectPriceHistory.tsx",
      "WhatsappAgentInbox.tsx",
      "ListingPriceReport.tsx",
    ];
    for (const file of aligned) {
      const text = read(`src/components/admin/${file}`);
      expect(text, file).toContain("<SourceLink");
      expect(text, file).not.toContain("> sursa");
      expect(text, file).not.toContain("hostname.replace");
    }
    // Niciun link spre source_url randat doar cu iconița ExternalLink, în tot Admin-ul.
    const walk = (dir: string): string[] =>
      readdirSync(resolve(process.cwd(), dir), { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith(".tsx") ? [`${dir}/${e.name}`] : [],
      );
    const iconOnly = /href=\{[^}]*source_?url[^}]*\}[^>]*>\s*<ExternalLink[^>]*\/>\s*<\/a>/i;
    for (const file of walk("src/components/admin")) {
      expect(iconOnly.test(read(file)), file).toBe(false);
    }
  });

  it("titlul cardului de triere și al variantei deschid anunțul original", () => {
    const text = read("src/components/admin/ScrapedListingsTriage.tsx");
    expect(text).toContain("href={l.source_url}");
    expect(text).toContain("href={m.source_url}");
    expect(text).toContain("<SourceLink url={l.source_url}");
  });
});
