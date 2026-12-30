import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * The owners page /proprietari-timisoara must be reachable from the main
 * site navigation and the footer — not only from the ads. It is indexable
 * (Adrian's decision, 30 Dec 2026) and submitted in the sitemap.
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

  it("is indexable and submitted in the sitemap", () => {
    expect(read("supabase/functions/generate-sitemap/index.ts")).toContain(
      '{ url: "/proprietari-timisoara"',
    );
    expect(read("scripts/generate-sitemap.ts")).toContain(
      '{ path: "/proprietari-timisoara"',
    );
    expect(read("src/pages/ProprietariTimisoara.tsx")).not.toContain("noIndex");
    expect(read("src/lib/publicRouteSeo.ts")).not.toContain("noindex: true");
  });

  it("is listed in llms.txt reference pages", () => {
    expect(read("scripts/generate-llms.ts")).toContain('"/proprietari-timisoara"');
  });
});
