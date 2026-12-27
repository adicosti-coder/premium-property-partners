import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");
const sql = read("supabase/migrations/20261227182500_oprire-alerta-orara.sql");

describe("garda oprire alertă orară: digestul rămâne, alerta nu revine", () => {
  it("migrarea dezactivează jobul orar, fără să-l șteargă", () => {
    expect(sql).toContain("prospect-new-listings-alert-hourly");
    expect(sql).toContain("cron.alter_job(j.jobid, active := false)");
    // Reversibil: fără unschedule, fără ștergeri.
    expect(sql).not.toContain("cron.unschedule");
    expect(sql).not.toMatch(/DELETE\s+FROM/i);
    expect(sql).not.toContain("DROP");
  });

  it("migrarea nu reactivează alerta și nu atinge digestul", () => {
    expect(sql).not.toContain("cron.schedule(");
    expect(sql).not.toContain("active := true);");
    // Digestul e doar numit ca păstrat, niciodată modificat.
    expect(sql).not.toMatch(/UPDATE\s+public\.automation_jobs/i);
    expect(sql).not.toContain("moderation-digest',");
  });
});
