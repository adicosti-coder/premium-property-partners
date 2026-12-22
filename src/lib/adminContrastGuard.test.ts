import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Adrian, 2026-12-22: red action text in Admin ("Marchează agenție",
// "Anunț expirat") was almost unreadable on dark cards because the dark
// theme's --destructive sat at 31% lightness. Keep it light enough for
// text on the dark card background, like --success and --warning.
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

describe("admin dark contrast", () => {
  it("dark destructive is light enough to read as text", () => {
    const dark = css.split(".dark {")[1] ?? "";
    const match = dark.match(/--destructive:\s*0\s+\d+%\s+(\d+)%/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThanOrEqual(60);
  });
});
