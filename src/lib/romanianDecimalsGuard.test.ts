import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă contra zecimalelor cu punct în textele românești (Adrian,
 * 18 dec 2026): româna folosește virgulă zecimală (9,4%, dobândă
 * 6,5%, 9,7/10, intervalele ROI din PDF-ul ghidului investitorului),
 * engleza păstrează punctul. Scanează literalele românești din src,
 * funcțiile edge și scripts, textul JSX de randament și llms-full.txt.
 */
const POINT_DECIMAL = /\d\.\d(?!\d)\s*(?:%|\/10|\/5|x\b)/;
const ROMANIAN =
  /[ăâîșț]|randament|dobând|comision|ocupare|chirie|proprietar|până|estimat|verificat|închiriere|vânzare|administrare|venit|pe an|curățenie|reputație|multiplicator|taxe notariale|impozit|scenari/i;
const ENGLISH =
  /\b(yield|estimated|annual|management|owner|apartment|rental|income|verified|per year|occupancy|commission|interest|returns|classic|hotel-style|short-term|properties|guests|cleaning|reports|monthly|transparent|premium|investment|investments|real estate|market|neighborhood|area|areas|location|travelers|business|demand|growth|potential|accessible|prices)\b/i;
const LITERAL = /"([^"\n]*)"|'([^'\n]*)'|`([^`\n]*)`/g;
const JSX_YIELD = />\s*\d\.\d(?!\d)\s*%\s*</;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.") && entry.name !== "translations.en.ts") yield path;
  }
}

describe("Romanian copy uses comma decimals", () => {
  it("no point decimals in Romanian string literals or JSX yield text", () => {
    const offenders: string[] = [];
    for (const base of ["src", "supabase/functions", "scripts"]) {
      for (const file of walk(resolve(process.cwd(), base))) {
        const lines = readFileSync(file, "utf8").split("\n");
        lines.forEach((line, index) => {
          const trimmed = line.trim();
          if (trimmed.startsWith("//") || trimmed.startsWith("*")) return;
          if (JSX_YIELD.test(line) && ROMANIAN.test(line) && !ENGLISH.test(line)) offenders.push(`${file}:${index + 1}: ${trimmed.slice(0, 160)}`);
          for (const match of line.matchAll(LITERAL)) {
            const literal = match[1] ?? match[2] ?? match[3] ?? "";
            if (POINT_DECIMAL.test(literal) && ROMANIAN.test(literal) && !ENGLISH.test(literal)) {
              offenders.push(`${file}:${index + 1}: ${literal.slice(0, 160)}`);
            }
          }
        });
      }
    }
    expect(offenders).toEqual([]);
  });

  it("llms-full.txt ratings and prices use comma decimals", () => {
    const llms = readFileSync(resolve(process.cwd(), "public/llms-full.txt"), "utf8");
    expect(llms).not.toMatch(/rating \d+\.\d\/10/);
    expect(llms).not.toMatch(/de la \d+\.\d+ €\/noapte/);
  });
});
