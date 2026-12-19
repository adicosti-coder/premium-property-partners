import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ADMIN_GROUPS, ALL_TABS, ARCHIVED_TABS, adminGroupIdForTab, canonicalAdminTabValue,
  defaultOpenAdminGroups, findTab, normalizeAdminTabList, toggleAdminGroup,
} from "@/components/admin/adminNavConfig";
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
    expect(byGroup["properties"]).toHaveLength(7);
    expect(byGroup["ai-scraper"]).toHaveLength(8);
    expect(byGroup["marketing"]).toHaveLength(7);
    expect(byGroup["system"]).toHaveLength(4);
    // Strângere duplicate 2026-12-19: 48 -> 33 de intrări vizibile.
    expect(visible).toHaveLength(33);
  });

  it("hub-urile noi sunt în meniu, paginile contopite nu", () => {
    for (const hub of ["hub-leads", "hub-properties", "hub-social", "hub-email", "hub-blog", "hub-security", "hub-system-health", "hub-whatsapp", "hub-make", "hub-distributie", "hub-seo", "hub-colectare", "hub-analize", "hub-continut"]) {
      expect(visible).toContain(hub);
    }
    for (const merged of [
      "meta-receipt", "chat-inbox", "wa-offers",
      "cazare", "investitii-premium", "cover-rotation", "photo-studio",
      "social-drafts", "social-posts", "reel-studio", "social-engine",
      "newsletter", "ab-testing", "blog-autopilot", "blog-cta-ab", "auto-publish-logs",
      "captcha", "email-health", "blog-error-feed", "not-found-logs", "property-analyses",
      "organic-traffic", "site-traffic",
      // Strângere duplicate 2026-12-19: paginile intră în hub-uri pe subiect.
      "automation", "channel-listings", "catalogs",
      "seo-optimizer", "seo-guide-generator", "content-improvement",
      "unified-pipeline", "publicate-realtrust", "anunturi-preluate", "whatsapp-edit-listing",
      "analize-anunturi", "rapoarte-pdf-analize", "harta-preturi", "investment-analysis",
      "community", "guest-guides", "local-tips", "video-testimonials", "hero-video", "poi",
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
    expect(canonicalAdminTabValue("seo-optimizer")).toBe("hub-seo");
    expect(canonicalAdminTabValue("unified-pipeline")).toBe("hub-colectare");
    expect(canonicalAdminTabValue("automation")).toBe("hub-make");
    expect(canonicalAdminTabValue("hero-video")).toBe("hub-continut");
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

  it("funcțiile unice rămân în meniu sau ca tab în hub, cu adresa veche validă", () => {
    for (const value of ["owner-codes", "team-access", "voice-agent", "triere-anunturi", "listing-import"]) {
      expect(visible).toContain(value);
    }
    // Unice, dar pe același subiect cu pipeline-ul: tab în hub, nu pierdute.
    for (const value of ["anunturi-preluate", "whatsapp-edit-listing"]) {
      expect(visible).not.toContain(value);
      expect(findTab(value)).toBeDefined();
      expect(ADMIN_TAB_KEYS).toContain(value);
      expect(HUBS["hub-colectare"].views).toContain(value);
    }
    expect(ALL_TABS.length).toBeGreaterThan(visible.length);
  });

  it("nicio pagină nu stă în două hub-uri deodată", () => {
    const views = Object.values(HUBS).flatMap((h) => h.views);
    expect(new Set(views).size).toBe(views.length);
  });
  it("grupurile sunt pliabile pe mobil: implicit doar grupul curent, Favoritele vizibile", () => {
    // Pe mobil sertarul pornește cu un singur grup deschis, cel al ecranului curent,
    // inclusiv când ecranul curent e o pagină contopită într-un hub.
    expect(defaultOpenAdminGroups("astazi", true)).toEqual(["flux"]);
    expect(defaultOpenAdminGroups("hub-seo", true)).toEqual(["ai-scraper"]);
    expect(defaultOpenAdminGroups("seo-optimizer", true)).toEqual(["ai-scraper"]);
    expect(defaultOpenAdminGroups("hub-leads", true)).toEqual(["operational"]);
    expect(adminGroupIdForTab("automation")).toBe("operational");
    // Pe desktop toate grupurile pornesc deschise, ca înainte.
    expect(defaultOpenAdminGroups("astazi", false)).toEqual(ADMIN_GROUPS.map((g) => g.id));
    // Comutarea manuală deschide/închide un grup fără a le atinge pe celelalte.
    expect(toggleAdminGroup(["flux"], "operational")).toEqual(["flux", "operational"]);
    expect(toggleAdminGroup(["flux", "operational"], "flux")).toEqual(["operational"]);
    // Gardă pe componentă: antetul grupului e buton pliabil accesibil, iar
    // Favoritele stau deasupra grupurilor, în afara oricărei plieri.
    const sidebar = readFileSync(resolve(process.cwd(), "src/components/admin/AppAdminSidebar.tsx"), "utf8");
    expect(sidebar).toContain("aria-expanded={isOpen}");
    expect(sidebar).toContain("defaultOpenAdminGroups(activeTab, isMobile)");
    expect(sidebar.indexOf("Favorite")).toBeLessThan(sidebar.indexOf("ADMIN_GROUPS.map"));
    expect(sidebar).not.toContain("pinnedTabs.length > 0 && isOpen");
  });

  it("etichetele din meniu și taburi sunt în română, adresele neschimbate", () => {
    // Adrian, 2026-12-19: etichete EN rămase (Automation, Social Engine,
    // Voice Agent, POI) traduse; valorile (adresele ?view= / /admin/<tab>)
    // și cuvintele-cheie de căutare EN rămân, ca vechile adrese și căutările
    // după numele vechi să meargă în continuare.
    expect(findTab("automation")?.label).toBe("Automatizări");
    expect(findTab("hub-social")?.label).toBe("Rețele sociale");
    expect(findTab("social-engine")?.label).toBe("Motor rețele sociale (Make.com)");
    expect(findTab("voice-agent")?.label).toBe("Agent vocal Andrei");
    expect(findTab("poi")?.label).toBe("Locuri de interes");
    expect(findTab("hub-tracking")?.label).toBe("Urmărire conversii");
    expect(findTab("hub-email")?.label).toBe("E-mail și urmărire");
    expect(findTab("hub-conversions")?.label).toBe("Conversii și parcurs");
    expect(ADMIN_GROUPS.map((g) => g.label)).toEqual([
      "Flux zilnic", "Operațional", "Proprietăți și anunțuri",
      "AI și colectare", "Marketing și analize", "Site și sistem",
    ]);
    const englishLabels = [
      "Automation", "Social Engine", "Voice Agent", "POI", "Dashboard",
      "Tracking", "Funnel", "Newsletter", "Captcha", "System Health",
      "Training Lab Andrei", "AI Cache", "AI Memory", "Pipeline Unificat",
      "Reviews", "Follow-up", "Hero Video & Text", "Marketing & Analytics",
    ];
    for (const tab of ALL_TABS) {
      expect(englishLabels, tab.value).not.toContain(tab.label);
      expect(tab.label, tab.value).not.toContain(" & ");
    }
    for (const hub of Object.values(HUBS)) {
      expect(englishLabels, hub.title).not.toContain(hub.title);
      expect(hub.title).not.toContain(" & ");
    }
    // Adresele vechi rămân valide după redenumire.
    for (const value of ["automation", "social-engine", "voice-agent", "poi"]) {
      expect(ADMIN_TAB_KEYS).toContain(value);
    }
  });
});
