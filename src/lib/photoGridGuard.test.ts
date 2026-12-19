import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PROFESSIONAL_PHOTO_TIERS,
  professionalPhotoPricingText,
} from "./professionalPhotoPricing";

/**
 * Gardă foto (Adrian, 19 dec 2026): grila 50/50 rămâne — studio/1
 * cameră 150 €, 2 camere 200 €, 3+ camere 300 €, total + TVA,
 * jumătate proprietar / jumătate RealTrust, la toate pachetele.
 * Suma fixă de 180 € dintr-un text mai nou e respinsă și nu trebuie
 * să reapară pe nicio suprafață (site, Andrei, llms, scripts).
 */
const PHOTO_CONTEXT = /foto|photo|photograph/i;
const FLAT_180 = /180\s*(€|EUR)\b|€\s*180\b|180\s*\+\s*TVA/i;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.(ts|tsx|txt)$/.test(entry.name) && !entry.name.includes(".test.")) yield path;
  }
}

describe("professional photos stay on the 50/50 grid, no flat 180 EUR", () => {
  it("grid tiers split exactly half / half", () => {
    expect(PROFESSIONAL_PHOTO_TIERS.map((t) => t.total)).toEqual([150, 200, 300]);
    for (const tier of PROFESSIONAL_PHOTO_TIERS) {
      expect(tier.owner).toBe(tier.total / 2);
      expect(tier.realTrust).toBe(tier.total / 2);
    }
    expect(professionalPhotoPricingText("ro")).not.toContain("180");
    expect(professionalPhotoPricingText("en")).not.toContain("180");
  });

  it("no copy prices photos at a flat 180 EUR", () => {
    const offenders: string[] = [];
    for (const base of ["src", "supabase/functions", "scripts", "public"]) {
      for (const file of walk(resolve(process.cwd(), base))) {
        readFileSync(file, "utf8").split("\n").forEach((line, index) => {
          const trimmed = line.trim();
          if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
          if (PHOTO_CONTEXT.test(line) && FLAT_180.test(line)) {
            offenders.push(`${file}:${index + 1}: ${trimmed.slice(0, 160)}`);
          }
        });
      }
    }
    expect(offenders).toEqual([]);
  });
});
