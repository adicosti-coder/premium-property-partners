import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pollDelayMs, shouldRunPoll } from "./adminPolling";

// Gardă (Adrian, 2026-12-19): politica unică de polling Admin — nimic nu
// rulează cu fila ascunsă. React Query: refetchIntervalInBackground false în
// App.tsx. Intervale manuale: numai useVisibleInterval. Excepție numită:
// progresul fals de upload din HeroVideoManager (nu e polling de date, e
// animație locală în timpul unui upload pornit manual).
const RAW_INTERVAL = "set" + "Interval";
const EXCEPTIONS = new Set(["src/components/admin/HeroVideoManager.tsx"]);
const MIGRATED = [
  "src/components/admin/ChatInboxPanel.tsx",
  "src/components/admin/AwaitingConsentTable.tsx",
  "src/components/admin/TwilioCallsLog.tsx",
  "src/components/admin/automation/VoiceQueueStatusCard.tsx",
  "src/components/admin/KeywordRadarLiveReport.tsx",
  "src/components/admin/VoiceAgentManager.tsx",
  "src/components/admin/AndreiBatchCampaignControl.tsx",
  "src/components/admin/SEOAutoPilot.tsx",
  "src/components/admin/ListingImporter.tsx",
  "src/pages/ScraperLeads.tsx",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("Politica unică de polling Admin (2026-12-19)", () => {
  it("polling-ul rulează doar cu fila vizibilă", () => {
    expect(shouldRunPoll("visible")).toBe(true);
    expect(shouldRunPoll("hidden")).toBe(false);
    expect(shouldRunPoll(undefined)).toBe(false);
    expect(pollDelayMs(30_000)).toBe(30_000);
    expect(pollDelayMs(null)).toBeNull();
    expect(pollDelayMs(0)).toBeNull();
  });

  it("React Query nu reîmprospătează în fundal", () => {
    const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    expect(app).toContain("refetchIntervalInBackground: false");
    expect(app).not.toContain("refetchIntervalInBackground: true");
  });

  it("niciun interval manual brut în Admin, în afara excepției numite", () => {
    const roots = ["src/components/admin", "src/pages/admin"];
    const offenders: string[] = [];
    for (const root of roots) {
      for (const path of sourceFiles(resolve(process.cwd(), root))) {
        const rel = path.slice(process.cwd().length + 1);
        if (EXCEPTIONS.has(rel)) continue;
        if (readFileSync(path, "utf8").includes(RAW_INTERVAL)) offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("fișierele migrate folosesc hook-ul partajat", () => {
    for (const file of MIGRATED) {
      const text = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(text, file).toContain("useVisibleInterval");
      expect(text, file).not.toContain(RAW_INTERVAL);
    }
  });
});
