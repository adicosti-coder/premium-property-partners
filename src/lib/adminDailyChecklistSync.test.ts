import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DAILY_CHECKLIST_STEPS,
  mergeCheckedSteps,
  sanitizeCheckedSteps,
} from "./adminDailyChecklist";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");
const [first, second] = DAILY_CHECKLIST_STEPS.map((s) => s.id);

describe("sincronizarea bifării checklistului între dispozitive", () => {
  it("păstrează doar pașii cunoscuți, fără duplicate, în ordinea checklistului", () => {
    expect(sanitizeCheckedSteps([second, first, second, "necunoscut", 42, null])).toEqual([first, second]);
    expect(sanitizeCheckedSteps("nu-i listă")).toEqual([]);
    expect(sanitizeCheckedSteps(undefined)).toEqual([]);
  });

  it("la prima încărcare unește localul cu sincronizatul, fără pierderi", () => {
    expect(mergeCheckedSteps([first], [second])).toEqual([first, second]);
    expect(mergeCheckedSteps([], [second])).toEqual([second]);
    expect(mergeCheckedSteps([first], null)).toEqual([first]);
  });

  it("migrarea creează o linie per zi, doar pentru admin autentificat", () => {
    const sql = read("supabase/migrations/20261225140000_admin-daily-checklist.sql");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.admin_daily_checklist");
    expect(sql).toContain("day date PRIMARY KEY");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql.match(/has_role\(auth\.uid\(\), 'admin'\)/g)?.length).toBeGreaterThanOrEqual(4);
    expect(sql).not.toContain("TO anon");
  });

  it("componenta sincronizează tolerant: localul rămâne fără migrare sau rețea", () => {
    const source = read("src/components/admin/DailyCommandCenter.tsx");
    expect(source).toContain('supabase.from("admin_daily_checklist" as never)');
    expect(source).toContain('onConflict: "day"');
    expect(source).toContain("mergeCheckedSteps(checkedRef.current, remote)");
    expect(source).toContain("window.localStorage.setItem(storageKey");
    expect(source).toContain('window.addEventListener("focus", onFocus)');
  });
});
