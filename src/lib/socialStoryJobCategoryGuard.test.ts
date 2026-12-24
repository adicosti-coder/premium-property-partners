import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Gardă: categoria jobului Story trebuie să treacă de constrângerea
 * automation_jobs_category_check. Prima aplicare a migrării a eșuat cu
 * rollback (24 dec 2026) pentru că folosea 'social', categorie nepermisă;
 * joburile sociale existente folosesc 'listing'.
 */
const migrationsDir = resolve(process.cwd(), "supabase/migrations");
const read = (name: string) => readFileSync(resolve(migrationsDir, name), "utf8");

/** Ultima definiție a constrângerii, în ordinea migrărilor. */
function allowedCategories(): string[] {
  let allowed: string[] = [];
  for (const name of readdirSync(migrationsDir).sort()) {
    if (!name.endsWith(".sql")) continue;
    const sql = read(name);
    for (const m of sql.matchAll(
      /automation_jobs_category_check[\s\S]*?CHECK \(category = ANY \(ARRAY\[([^\]]+)\]\)\)/g,
    )) {
      allowed = [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    }
  }
  return allowed;
}

describe("job Story programat — categorie validă", () => {
  const migration = read("20261224180000_social_story_scheduled_job.sql");

  it("constrângerea permite exact categoriile cunoscute", () => {
    expect(allowedCategories()).toEqual(["lead", "seo", "system", "blog", "ai", "listing"]);
  });

  it("categoria jobului Story e permisă de constrângere", () => {
    const m = migration.match(/'social\.story_scheduled_posts',\s*'([a-z_]+)'/);
    expect(m).not.toBeNull();
    expect(allowedCategories()).toContain(m![1]);
    expect(m![1]).toBe("listing");
  });
});
