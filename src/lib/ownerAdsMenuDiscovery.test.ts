import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * The owners landing page /proprietari-timisoara must be reachable from the
 * main site navigation, the footer and the sitemap — not only from the ads.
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

  it("is listed in the static sitemap", () => {
    expect(read("supabase/functions/generate-sitemap/index.ts")).toContain(
      '{ url: "/proprietari-timisoara"',
    );
  });

  it("is listed in llms.txt reference pages", () => {
    expect(read("scripts/generate-llms.ts")).toContain('"/proprietari-timisoara"');
  });
});
