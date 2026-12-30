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

  it("lookup-ul anonim nu filtrează pe needs_review și e fail-closed", () => {
    // Coloana needs_review nu e acordată rolului anon: filtrarea pe ea dădea
    // 401, lista revenea null și sitemap-ul publicat rămânea murdar.
    expect(script).not.toContain("or=(needs_review.is.null,needs_review.eq.false)&select=slug");
    expect(script).toContain("properties?is_active=eq.true&select=slug");
    // Fără lista publică verificată nu se listează nicio proprietate și
    // fișierul dinamic comis (curat) rămâne neatins.
    expect(script).toContain("!publicPropertySlugs || !publicPropertySlugs.has(propertySlug)");
    expect(script).toContain("keeping existing sitemap-dynamic.xml");
  });

  it("nu atinge blocarea intenționată din robots.txt; proprietari e în sitemap", () => {
    const robots = readFileSync("public/robots.txt", "utf8");
    expect(robots).toContain("Disallow: /autentificare-proprietar");
    expect(script).toContain('{ path: "/proprietari-timisoara"');
  });
});
