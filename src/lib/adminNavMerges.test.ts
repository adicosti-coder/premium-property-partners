import { describe, expect, it } from "vitest";
import { ADMIN_GROUPS, ALL_TABS, ARCHIVED_TABS, canonicalAdminTabValue, findTab, normalizeAdminTabList } from "@/components/admin/adminNavConfig";
import { HUBS } from "@/components/admin/AdminHub";
import { ADMIN_TAB_KEYS } from "@/components/admin/adminTabLoaders";

const visible = ADMIN_GROUPS.flatMap((g) => g.items.map((i) => i.value));
const byGroup = Object.fromEntries(ADMIN_GROUPS.map((g) => [g.id, g.items.map((i) => i.value)]));

describe("contopiri Admin (2026-12-18)", () => {
  it("meniul vizibil nu are duplicate", () => {
    expect(new Set(visible).size).toBe(visible.length);
  });

  it("grupurile au numărul de intrări după contopire", () => {
    expect(byGroup["flux"]).toHaveLength(2);
    expect(byGroup["operational"]).toHaveLength(5);
    expect(byGroup["properties"]).toHaveLength(8);
    expect(byGroup["ai-scraper"]).toHaveLength(16);
    expect(byGroup["marketing"]).toHaveLength(10);
    expect(byGroup["system"]).toHaveLength(7);
  });

  it("hub-urile noi sunt în meniu, paginile contopite nu", () => {
    for (const hub of ["hub-leads", "hub-properties", "hub-social", "hub-email", "hub-blog", "hub-security", "hub-system-health", "hub-whatsapp"]) {
      expect(visible).toContain(hub);
    }
    for (const merged of [
      "meta-receipt", "chat-inbox", "wa-offers",
      "cazare", "investitii-premium", "cover-rotation", "photo-studio",
      "social-drafts", "social-posts", "reel-studio", "social-engine",
      "newsletter", "ab-testing", "blog-autopilot", "blog-cta-ab", "auto-publish-logs",
      "captcha", "email-health", "blog-error-feed", "not-found-logs", "property-analyses",
      "organic-traffic", "site-traffic",
    ]) {
      expect(visible).not.toContain(merged);
    }
  });

  it("arhivatele ies din meniu, dar adresele vechi rămân valide", () => {
    for (const value of ARCHIVED_TABS) {
      expect(visible).not.toContain(value);
      expect(findTab(value)).toBeDefined();
      expect(ADMIN_TAB_KEYS).toContain(value);
    }
  });

  it("fiecare pagină contopită rămâne accesibilă ca tab în hub, cu loader", () => {
    for (const hub of Object.values(HUBS)) {
      for (const view of hub.views) {
        expect(findTab(view), view).toBeDefined();
        expect(ADMIN_TAB_KEYS, view).toContain(view);
      }
    }
  });

  it("favoritele/recentele vechi se normalizează la intrarea canonică vizibilă", () => {
    // Favoritele implicite vechi arătau spre căi paralele arhivate/contopite.
    expect(canonicalAdminTabValue("dashboard")).toBe("astazi");
    expect(canonicalAdminTabValue("leads")).toBe("hub-leads");
    expect(canonicalAdminTabValue("prospect-listings")).toBe("flux-proprietari");
    expect(canonicalAdminTabValue("whatsapp-queue")).toBe("hub-whatsapp");
    expect(canonicalAdminTabValue("owner-search")).toBe("flux-proprietari");
    // Arhivat fără echivalent viu: iese din Favorite/Recente, adresa rămâne validă.
    expect(canonicalAdminTabValue("ai-memory")).toBeUndefined();
    expect(findTab("ai-memory")).toBeDefined();
    // Dedupe după canonicalizare și excluderea favoritelor din Recente.
    expect(normalizeAdminTabList(["dashboard", "astazi", "leads", "hub-leads"])).toEqual(["astazi", "hub-leads"]);
    expect(normalizeAdminTabList(["voice-agent", "hub-leads"], ["hub-leads"])).toEqual(["voice-agent"]);
    for (const value of normalizeAdminTabList(["dashboard", "leads", "prospect-listings"])) {
      expect(visible).toContain(value);
    }
  });

  it("funcțiile unice rămân în meniu", () => {
    for (const value of ["owner-codes", "anunturi-preluate", "whatsapp-edit-listing", "team-access", "voice-agent", "triere-anunturi", "listing-import"]) {
      expect(visible).toContain(value);
    }
    expect(ALL_TABS.length).toBeGreaterThan(visible.length);
  });
});
