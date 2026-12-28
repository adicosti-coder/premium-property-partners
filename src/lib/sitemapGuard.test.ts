import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { STATIC_PAGES, STATIC_PAGES_LASTMOD } from "../../supabase/functions/_shared/sitemapBuilder";
import { sitemapLanguageBlocks } from "../../supabase/functions/_shared/seoLanguage";

/**
 * Guard for the 28 Dec 2026 Search Console triage: `?lang=en` variants were
 * 33 of the 72 "Discovered – not indexed" URLs and diluted crawl of the
 * Romanian commercial pages. They stay hreflang alternates, never <loc>s;
 * commercial pages carry real 0.9–1.0 priority, categories 0.4, and every
 * listed URL has a real <lastmod>.
 */
describe("sitemap crawl focus", () => {
  it("never lists ?lang=en as a loc, keeps it as hreflang alternate", () => {
    const xml = sitemapLanguageBlocks("/blog/articol", true, { priority: "0.7" });
    expect(xml).not.toContain("<loc>https://realtrust.ro/blog/articol?lang=en</loc>");
    expect(xml).toContain('hreflang="en" href="https://realtrust.ro/blog/articol?lang=en"');
    expect(xml.match(/<loc>/g)).toHaveLength(1);
  });

  it("commercial static pages outrank articles, categories are low, no duplicates", () => {
    const byUrl = new Map(STATIC_PAGES.map((p) => [p.url, p.priority]));
    expect(byUrl.size).toBe(STATIC_PAGES.length);
    for (const url of ["/cazare", "/despre-noi", "/procesul-nostru", "/preturi", "/zona/fabric", "/complexe/vivalia"]) {
      expect(Number(byUrl.get(url)), url).toBeGreaterThanOrEqual(0.9);
    }
    for (const page of STATIC_PAGES.filter((p) => p.url.startsWith("/blog/categorie/"))) {
      expect(page.priority, page.url).toBe("0.4");
    }
    expect(STATIC_PAGES_LASTMOD).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("build script drops English locs and enforces priority/lastmod", () => {
    const script = readFileSync(resolve("scripts/generate-sitemap.ts"), "utf8");
    expect(script).toContain("English variants are hreflang alternates only, never a listed <loc>");
    expect(script).toContain("enforcePriorityAndLastmod");
    expect(script).toContain(`const STATIC_PAGES_LASTMOD = "${STATIC_PAGES_LASTMOD}"`);
  });

  it("committed sitemaps list no English loc and carry lastmod everywhere", () => {
    for (const file of ["public/sitemap-static.xml", "public/sitemap-dynamic.xml"]) {
      const xml = readFileSync(resolve(file), "utf8");
      expect(xml, file).not.toContain("?lang=en</loc>");
      const locs = xml.match(/<loc>/g)?.length ?? 0;
      expect(xml.match(/<lastmod>/g)?.length, file).toBe(locs);
    }
    const dynamic = readFileSync(resolve("public/sitemap-dynamic.xml"), "utf8");
    expect(dynamic).toContain('hreflang="en"');
  });
});
