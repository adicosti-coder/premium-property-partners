import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");
const sql = read("supabase/migrations/20261225143000_admin-daily-checklist-curatare.sql");

describe("curățarea automată a liniilor vechi din checklistul zilnic", () => {
  it("păstrează ultimele 90 de zile, ziua socotită la Europe/Bucharest", () => {
    const deletes = sql.match(/DELETE FROM public\.admin_daily_checklist/g) ?? [];
    // O dată la aplicarea migrării, apoi zilnic din cron.
    expect(deletes).toHaveLength(2);
    expect(sql.match(/interval '90 days'/g)).toHaveLength(2);
    expect(sql.match(/AT TIME ZONE 'Europe\/Bucharest'/g)).toHaveLength(2);
    // Niciodată ștergere necondiționată a întregii tabele.
    expect(sql).not.toMatch(/DELETE FROM public\.admin_daily_checklist\s*;/);
  });

  it("programează jobul zilnic idempotent, cu același nume", () => {
    expect(sql).toContain("cron.unschedule('admin-daily-checklist-cleanup')");
    expect(sql).toContain("cron.schedule(");
    expect(sql).toContain("'admin-daily-checklist-cleanup'");
    expect(sql).toContain("'15 3 * * *'");
  });

  it("nu deschide ștergerea spre admin, authenticated sau anon", () => {
    expect(sql).not.toContain("CREATE POLICY");
    expect(sql).not.toContain("TO anon");
    expect(sql).not.toContain("TO authenticated");
  });
});
