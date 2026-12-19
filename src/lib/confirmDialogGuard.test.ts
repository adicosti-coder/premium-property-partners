import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

// Gardă (Adrian, 2026-12-19): nicio confirmare Admin pe dialogul nativ al
// browserului. Toate trec prin ConfirmActionDialog (direct sau prin
// useConfirmAction), cu consecința scrisă în română și buton numit după
// acțiune — nimic public / în masă / distructiv dintr-un singur click.
const BANNED = ["window" + ".confirm", "globalThis" + ".confirm"];

const MIGRATED = [
  "src/components/admin/RevokedListingsPanel.tsx",
  "src/components/admin/automation/AutomationKillSwitch.tsx",
  "src/components/admin/ProspectTriageQueue.tsx",
  "src/components/admin/AutoConsentedListings.tsx",
  "src/components/admin/ProspectPersonaSnapshot.tsx",
  "src/components/admin/SEOOptimizerManager.tsx",
  "src/pages/admin/FastReview.tsx",
  "src/pages/ProspectListings.tsx",
  "src/components/NotificationBell.tsx",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("Confirmări pe dialogul partajat, fără dialog nativ (2026-12-19)", () => {
  it("niciun fișier din src nu folosește confirmarea nativă a browserului", () => {
    const offenders = sourceFiles(resolve(process.cwd(), "src"))
      .filter((path) => !path.endsWith("confirmDialogGuard.test.ts"))
      .filter((path) => {
        const text = readFileSync(path, "utf8");
        return BANNED.some((needle) => text.includes(needle));
      });
    expect(offenders).toEqual([]);
  });

  it("fișierele migrate cer confirmarea prin hook-ul partajat și randă dialogul", () => {
    for (const file of MIGRATED) {
      const text = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(text, file).toContain("useConfirmAction");
      expect(text, file).toContain("confirm.dialog");
      expect(text, file).toContain("confirm.ask({");
    }
  });
});
