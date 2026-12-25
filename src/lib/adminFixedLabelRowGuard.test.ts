import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Test-gardă generic (25.12.2026), după defectul din „Optimizare Facebook &
// Instagram”: etichetă cu lățime fixă pe mobil (w-24 shrink-0) + text
// flexibil (min-w-0 flex-1) + buton pe același rând. Pe telefon textului îi
// rămânea o coloană îngustă, rupt pe verticală („Ap / art / a / m / en / t
// …”), deși rândul avea flex-wrap: textul flexibil se strânge în loc să
// treacă pe rândul următor. Forma corectă e stivuirea pe mobil (flex-col,
// eticheta sus, textul pe toată lățimea, butonul sub el), rândul revenind
// de la sm: în sus, cu lățimea fixă doar sm:w-*.
//
// Garda scanează toate ecranele Admin și pică dacă tiparul reapare într-un
// ecran nou. Miniaturile foto (h-* + w-* shrink-0) nu sunt etichete și sunt
// excluse; la fel rândurile deja stivuite pe mobil (flex-col) sau cu textul
// pe toată lățimea (w-full).

const CLASS_ATTR =
  /className=(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/g;
const FIXED_LABEL_WIDTH = /^w-(?:1[4-9]|2\d|3\d|40|\[(?:[8-9]\d|1[0-6]\d)px\])$/;
const THUMBNAIL_HEIGHT = /^h-\d+$/;
const WINDOW_CHARS = 1800;
const CONTAINER_LOOKBACK_CHARS = 500;

function classValue(match: RegExpMatchArray): string {
  return match[1] ?? match[2] ?? match[3] ?? "";
}

function tokens(cls: string): string[] {
  return cls.split(/\s+/).filter(Boolean);
}

function isFixedLabel(cls: string): boolean {
  const toks = tokens(cls);
  return (
    toks.some((t) => FIXED_LABEL_WIDTH.test(t)) &&
    toks.includes("shrink-0") &&
    !toks.some((t) => THUMBNAIL_HEIGHT.test(t))
  );
}

function isFlexibleText(cls: string): boolean {
  const toks = tokens(cls);
  return (
    toks.includes("min-w-0") &&
    toks.includes("flex-1") &&
    !toks.includes("w-full")
  );
}

/** Returnează liniile (1-indexate) unde tiparul interzis apare în sursă. */
export function findFixedLabelRowViolations(source: string): number[] {
  const violations: number[] = [];
  for (const match of source.matchAll(CLASS_ATTR)) {
    if (!isFixedLabel(classValue(match))) continue;
    const start = match.index ?? 0;

    // Rând deja stivuit pe mobil: containerul dinainte are flex-col.
    const before = source.slice(
      Math.max(0, start - CONTAINER_LOOKBACK_CHARS),
      start,
    );
    const stacked = [...before.matchAll(CLASS_ATTR)].some((m) =>
      tokens(classValue(m)).includes("flex-col"),
    );
    if (stacked) continue;

    const window = source.slice(start, start + WINDOW_CHARS);
    let flexibleTextAt = -1;
    for (const inner of window.matchAll(CLASS_ATTR)) {
      if (isFlexibleText(classValue(inner))) {
        flexibleTextAt = inner.index ?? -1;
        break;
      }
    }
    if (flexibleTextAt < 0) continue;

    const buttonAt = window.search(/<(?:Button|button)\b/);
    if (buttonAt < 0 || buttonAt < flexibleTextAt) continue;

    violations.push(source.slice(0, start).split("\n").length);
  }
  return violations;
}

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...tsxFiles(full));
    else if (entry.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("gardă generică: etichetă fixă + text flexibil + buton în Admin", () => {
  it("tiparul interzis nu apare în niciun ecran Admin", () => {
    const roots = ["src/components/admin", "src/pages/admin"];
    const offenders: string[] = [];
    for (const root of roots) {
      for (const file of tsxFiles(join(process.cwd(), root))) {
        const source = readFileSync(file, "utf8");
        for (const line of findFixedLabelRowViolations(source)) {
          offenders.push(`${relative(process.cwd(), file)}:${line}`);
        }
      }
    }
    expect(
      offenders,
      "Stivuiește pe mobil (flex-col, text w-full, buton sub text); " +
        "lățimea fixă a etichetei doar de la sm: în sus (sm:w-*).",
    ).toEqual([]);
  });

  it("prinde defectul original din Optimizare Facebook & Instagram", () => {
    const bad = `
      <div className="flex flex-wrap items-start gap-2">
        <span className="w-24 shrink-0 pt-2 text-xs uppercase">{label}</span>
        <div className="min-w-0 flex-1"><p>{value}</p></div>
        <Button className="min-h-12 shrink-0">Copiază</Button>
      </div>`;
    expect(findFixedLabelRowViolations(bad)).toHaveLength(1);
  });

  it("forma stivuită pe mobil trece", () => {
    const good = `
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
        <span className="sm:w-24 sm:shrink-0 sm:pt-2 text-xs uppercase">{label}</span>
        <div className="w-full min-w-0 sm:w-auto sm:flex-1"><p>{value}</p></div>
        <Button className="min-h-12 shrink-0 self-start">Copiază</Button>
      </div>`;
    expect(findFixedLabelRowViolations(good)).toEqual([]);
  });

  it("miniatura foto lângă text și buton nu e etichetă", () => {
    const thumbnail = `
      <div className="flex gap-3">
        <img className="h-20 w-28 shrink-0 rounded object-cover" alt="" />
        <div className="min-w-0 flex-1"><p>{description}</p></div>
        <Button className="min-h-12">Aprobă</Button>
      </div>`;
    expect(findFixedLabelRowViolations(thumbnail)).toEqual([]);
  });

  it("eticheta fixă fără buton pe rând trece", () => {
    const noButton = `
      <div className="flex items-start gap-2">
        <span className="w-24 shrink-0 text-xs uppercase">{label}</span>
        <div className="min-w-0 flex-1"><p>{value}</p></div>
      </div>`;
    expect(findFixedLabelRowViolations(noButton)).toEqual([]);
  });
});
