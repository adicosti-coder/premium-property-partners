import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Gardă Search Console (24 dec 2026): proprietățile ascunse (needs_review)
// răspund 404 public, dar erau trimise în sitemap, unde Google le raporta
// negăsite/neindexate. Niciun generator de sitemap nu le mai listează.
const edge = readFileSync("supabase/functions/generate-sitemap/index.ts", "utf8");
const builder = readFileSync("supabase/functions/_shared/sitemapBuilder.ts", "utf8");
const script = readFileSync("scripts/generate-sitemap.ts", "utf8");

describe("sitemapPublicPropertiesGuard", () => {
  it("funcția edge și builderul partajat exclud proprietățile needs_review", () => {
    expect(edge).toContain('.or("needs_review.is.null,needs_review.eq.false")');
    expect(builder).toContain('.or("needs_review.is.null,needs_review.eq.false")');
  });

  it("generatorul de build filtrează după lista proprietăților publice", () => {
    expect(script).toContain("fetchPublicPropertySlugs");
    expect(script).toContain("publicPropertySlugs.has(propertySlug)");
    expect(script).toContain("isListable(b, publicSlugs, publicPropertySlugs)");
  });

  it("nu atinge blocarea intenționată din robots.txt și nici noindex-ul proprietari", () => {
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots).toContain("Disallow: /autentificare-proprietar");
    expect(script).toContain('"/proprietari-timisoara"');
  });
});
