import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  ADMIN_TRASH_PREFIX,
  SENSITIVE_SNAPSHOT_TABLES,
  shouldOfferUndo,
  snapshotInAudit,
  trashPathFor,
} from "./adminDelete";

// Gardă (Adrian, 2026-12-19): ștergerile din Admin sunt reversibile, cu undo
// și audit. Nicio ștergere directă `supabase.from(...).delete()` și nicio
// ștergere de fișier `storage...remove(...)` în suprafețele Admin — toate
// trec prin `src/lib/adminDelete.ts` (snapshot înainte, audit înainte de
// ștergere, undo din toast; fișierele se mută în coșul reversibil).
// Excepțiile numite (GDPR, cache regenerabil) sunt opțiuni ale helper-ului,
// nu căi directe.

const ADMIN_DIRS = ["src/components/admin", "src/pages/admin"];
const ADMIN_FILES = ["src/pages/ProspectListings.tsx", "src/pages/ScraperLeads.tsx"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

function adminSources(): { path: string; text: string }[] {
  const files = [
    ...ADMIN_DIRS.flatMap((dir) => sourceFiles(resolve(process.cwd(), dir))),
    ...ADMIN_FILES.map((file) => resolve(process.cwd(), file)),
  ];
  return files.map((path) => ({ path, text: readFileSync(path, "utf8") }));
}

describe("Ștergeri Admin reversibile, cu undo și audit (2026-12-19)", () => {
  it("nicio ștergere directă din baza de date în Admin", () => {
    const offenders = adminSources()
      .filter(({ text }) => /supabase(?:\s+as\s+any)?\)?\s*\.\s*from\([^)]*\)\s*\.\s*delete\(\)/.test(text)
        || /\.from\([^)]*\)\s*\n?\s*\.delete\(\)/.test(text))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("nicio ștergere directă de fișier din storage în Admin", () => {
    const offenders = adminSources()
      .filter(({ text }) => /\.storage\s*(?:\n\s*)?\.from\([^)]*\)\s*(?:\n\s*)?\.remove\(/.test(text))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("helper-ul auditează înainte de ștergere și oprește ștergerea fără audit", () => {
    const helper = readFileSync(resolve(process.cwd(), "src/lib/adminDelete.ts"), "utf8");
    expect(helper).toContain("admin_audit_log");
    expect(helper.indexOf('action: "admin_delete"')).toBeLessThan(helper.indexOf(".delete()"));
    expect(helper).toContain("Ștergerea a fost oprită: auditul nu s-a putut scrie");
    expect(helper).toContain("admin_delete_undo");
    expect(helper).toContain(ADMIN_TRASH_PREFIX);
  });

  it("undo-ul se oferă doar pentru ștergeri reale, nesilențioase, cu snapshot", () => {
    expect(shouldOfferUndo(1)).toBe(true);
    expect(shouldOfferUndo(0)).toBe(false);
    expect(shouldOfferUndo(3, { silent: true })).toBe(false);
    expect(shouldOfferUndo(3, { snapshot: "none" })).toBe(false);
  });

  it("snapshot-ul tabelelor sensibile nu ajunge în audit", () => {
    for (const table of SENSITIVE_SNAPSHOT_TABLES) {
      expect(snapshotInAudit(table), table).toBe(false);
    }
    expect(snapshotInAudit("blog_articles")).toBe(true);
    expect(snapshotInAudit("blog_articles", { snapshot: "none" })).toBe(false);
  });

  it("fișierele șterse merg în coșul reversibil, cu calea originală păstrată", () => {
    expect(trashPathFor("a/b.jpg", "2026-12-19")).toBe("__admin_trash__/2026-12-19/a/b.jpg");
  });
});
