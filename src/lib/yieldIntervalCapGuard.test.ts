import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă contra intervalelor de randament peste plafon (Adrian,
 * 18 dec 2026): plafonul public de 9,4% net se aplică și intervalelor
 * scrise ca text (ex. intervalul orientativ ROI City of Mara, ajuns
 * 8,4–9,6% după corectura de zecimală), nu doar cifrelor trecute prin
 * yieldDisplay.ts. Scanează src, funcțiile edge și scripts după
 * intervale de mărime plauzibilă pentru randament (capăt jos sub 12%,
 * capăt sus peste 9,4% și cel mult 20%) cu context ROI/randament/yield
 * în apropiere. Intervalele brute, de apreciere, de ocupare sau de
 * creștere a prețurilor rămân legitime peste plafon, ca în nota
 * explicativă a plafonului, deci sunt excluse după cuvântul dinaintea
 * intervalului.
 */
const CAP = 9.4;
const INTERVALS = [
  /(\d+(?:[.,]\d+)?)\s*[–—-]\s*(\d+(?:[.,]\d+)?)\s*%/g,
  /(?:între|between)\s+(\d+(?:[.,]\d+)?)\s*%\s*(?:și|and)\s*(\d+(?:[.,]\d+)?)\s*%/gi,
];
const YIELD_CONTEXT = /\broi\b|randament|yield|returns/i;
const NOT_NET_YIELD =
  /ocupare|occupancy|apreciere|appreciation|brut|gross|randament total|total \(yield|creștere|increase/i;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.")) yield path;
  }
}

describe("Yield intervals stay under the 9.4% cap", () => {
  it("no net-yield interval in copy exceeds the cap", () => {
    const offenders: string[] = [];
    for (const base of ["src", "supabase/functions", "scripts"]) {
      for (const file of walk(resolve(process.cwd(), base))) {
        const lines = readFileSync(file, "utf8").split("\n");
        lines.forEach((line, index) => {
          const trimmed = line.trim();
          if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
          for (const pattern of INTERVALS) {
            for (const match of line.matchAll(pattern)) {
              const low = Number(match[1].replace(",", "."));
              const high = Number(match[2].replace(",", "."));
              if (!(low < 12 && high > CAP && high <= 20)) continue;
              const start = match.index ?? 0;
              const window = line.slice(Math.max(0, start - 90), start + match[0].length + 45);
              const before = line.slice(Math.max(0, start - 45), start);
              if (YIELD_CONTEXT.test(window) && !NOT_NET_YIELD.test(before)) {
                offenders.push(`${file}:${index + 1}: ${match[0]} :: ${trimmed.slice(0, 160)}`);
              }
            }
          }
        });
      }
    }
    expect(offenders).toEqual([]);
  });
});
