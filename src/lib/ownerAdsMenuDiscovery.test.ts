import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * The owners landing page /proprietari-timisoara must be reachable from the
 * main site navigation and the footer — not only from the ads. It ships
 * `noindex` on purpose (ads landing), so it must NOT be submitted in the
 * sitemap: Search Console reports submitted noindex URLs as excluded.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("proprietari-timisoara is discoverable on realtrust.ro", () => {
  it("is linked from the header menu", () => {
    const header = read("src/components/Header.tsx");
    expect(header).toContain('href: "/proprietari-timisoara"');
  });

  it("is linked from the footer", () => {
    expect(read("src/components/Footer.tsx")).toContain('href: "/proprietari-timisoara"');
  });

  it("is not submitted in the sitemap while it ships noindex", () => {
    expect(read("supabase/functions/generate-sitemap/index.ts")).not.toContain(
      '{ url: "/proprietari-timisoara"',
    );
    expect(read("scripts/generate-sitemap.ts")).toContain('"/proprietari-timisoara"');
    expect(read("src/pages/ProprietariTimisoara.tsx")).toContain("noIndex");
  });

  it("is listed in llms.txt reference pages", () => {
    expect(read("scripts/generate-llms.ts")).toContain('"/proprietari-timisoara"');
  });
});
