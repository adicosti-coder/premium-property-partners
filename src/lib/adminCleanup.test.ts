import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ADMIN_GROUPS, ARCHIVED_COMPONENTS, ARCHIVED_ROUTE_TABS, ARCHIVED_TABS, findTab } from "@/components/admin/adminNavConfig";
import { ADMIN_TAB_KEYS } from "@/components/admin/adminTabLoaders";
import { getLegacyBookingPropertyId } from "@/lib/legacyBookingPropertyId";
import { evaluateSecurityChecks } from "@/lib/securityChecks";

const visible = ADMIN_GROUPS.flatMap((g) => g.items.map((i) => i.value));
const read = (p: string) => readFileSync(p, "utf8");

describe("curățenie resturi Admin (2026-12-18)", () => {
  it("rutele admin autonome sunt toate în spatele gărzii MFA", () => {
    const app = read("src/App.tsx");
    for (const route of ["/admin/stare-baza", "/admin/viteza-site"]) {
      const line = app.split("\n").find((l) => l.includes(`path="${route}"`));
      expect(line, route).toContain("AdminMfaRoute");
    }
    // Nicio rută /admin/* fără gardă (redirecturile spre rute păzite sunt ok).
    for (const line of app.split("\n")) {
      // /admin/:adminTab e shell-ul Admin, păzit intern de AdminMFAGuard.
      if (line.includes('path="/admin/') && !line.includes("RedirectWithQuery") && !line.includes('path="/admin/:adminTab"')) {
        expect(line, line.trim()).toContain("AdminMfaRoute");
      }
    }
  });

  it("secțiunile inaccesibile sunt arhivate reversibil: adresă validă, meniu curat", () => {
    for (const value of ["prospects", "scraper-status", "agency-ai", "prospect-pipeline", "scraper-monitor"]) {
      expect(ARCHIVED_TABS.has(value), value).toBe(true);
      expect(visible, value).not.toContain(value);
      expect(findTab(value), value).toBeDefined();
      expect(ADMIN_TAB_KEYS, value).toContain(value);
    }
  });

  it("rutele fără link în meniu sunt găsite prin căutare, pe ruta lor", () => {
    for (const tab of ARCHIVED_ROUTE_TABS) {
      expect(visible).not.toContain(tab.value);
      expect(findTab(tab.value)?.externalRoute).toBe(`/admin/${tab.value}`);
    }
  });

  it("componentele orfane sunt arhivate documentat, cele fără props au tab arhivat", () => {
    expect([...ARCHIVED_COMPONENTS]).toEqual([
      "ReferralManager", "TwilioCallsLog", "AndreiProfileScoresChart",
      "ScraperLeadActions", "GoogleIndexingBadge", "AdminCommandPalette",
    ]);
    for (const name of ARCHIVED_COMPONENTS) {
      expect(read(`src/components/admin/${name}.tsx`)).toContain("ARHIVAT reversibil");
    }
    for (const value of ["referral-manager", "twilio-calls-log", "andrei-profile-scores"]) {
      expect(findTab(value), value).toBeDefined();
      expect(ADMIN_TAB_KEYS, value).toContain(value);
      expect(visible, value).not.toContain(value);
    }
  });

  it("calendarul rezervărilor folosește maparea partajată, nu property_id hardcodat", () => {
    const calendar = read("src/components/admin/PropertyBookingsCalendar.tsx");
    expect(calendar).not.toContain("property_id: 1");
    expect(calendar).toContain("getLegacyBookingPropertyId(propertyId)");
    expect(calendar).toContain('.eq("property_id", legacyPropertyId)');
    // Aceeași mapare ca pagina Oaspeți și instrumentele vocale.
    expect(read("src/pages/Guests.tsx")).toContain('from "@/lib/legacyBookingPropertyId"');
    expect(read("src/lib/voiceBookingTools.ts")).toContain('from "@/lib/legacyBookingPropertyId"');
    expect(getLegacyBookingPropertyId("12345678-1234-1234-1234-123456789abc")).toBe(0x12345678 % 1000000);
    expect(getLegacyBookingPropertyId("nu-e-uuid")).toBeNull();
  });

  it("checklist-ul de securitate e verificări reale, fără bifare manuală", () => {
    const panel = read("src/components/admin/SecurityChecklist.tsx");
    expect(panel).not.toContain("localStorage.");
    expect(panel).not.toContain("Marchează Tot");
    expect(panel).toContain("has_valid_admin_mfa");
    const good = evaluateSecurityChecks({
      mfaValid: true, captchaAttempts7d: 12, captchaFailures7d: 3,
      unacknowledgedEmailFailures: 0, chatbotErrors24h: 0,
      failingAutomationJobs: 0, failedCronRuns24h: 0,
    });
    expect(good.every((c) => c.status === "ok")).toBe(true);
    const bad = evaluateSecurityChecks({
      mfaValid: false, captchaAttempts7d: 0, captchaFailures7d: 0,
      unacknowledgedEmailFailures: 2, chatbotErrors24h: null,
      failingAutomationJobs: 1, failedCronRuns24h: 4,
    });
    expect(bad.find((c) => c.id === "mfa")?.status).toBe("fail");
    expect(bad.find((c) => c.id === "captcha")?.status).toBe("warn");
    expect(bad.find((c) => c.id === "chatbot-errors")?.status).toBe("unknown");
  });

  it("Blog Manager: re-audit pe calea reală, fără salvare bulk falsă", () => {
    const blog = read("src/components/admin/BlogManager.tsx");
    expect(blog).not.toContain('invoke("seo-audit"');
    expect(blog).toContain("reauditWithRecovery");
    expect(blog).not.toContain("handleBulkSave");
    expect(blog).not.toContain("Salvează bulk");
  });
});
