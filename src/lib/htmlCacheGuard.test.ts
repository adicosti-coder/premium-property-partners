import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Rădăcina defectului „publish invizibil pe telefon” (25.12.2026): documentul
// HTML avea max-age=300 + stale-while-revalidate=86400 pe /*, deci browserul
// servea întâi HTML-ul vechi (bundle-ul anterior) și reîmprospăta în fundal.
// Checklistul zilnic a lipsit din capturi de trei ori deși era live în main.
const headers = readFileSync(join(process.cwd(), "public/_headers"), "utf8");
const serviceWorker = readFileSync(join(process.cwd(), "public/pwa-sw.js"), "utf8");

describe("cache document HTML", () => {
  it("rutele de document revalidează, nu servesc HTML vechi", () => {
    for (const route of ["/", "/index.html", "/admin", "/admin/*"]) {
      const rule = new RegExp(`^${route.replace(/[.*+?^${"{}"}()|[\]\\]/g, "\\$&")}$\\n  Cache-Control: no-cache$`, "m");
      expect(headers).toMatch(rule);
    }
  });

  it("asset-urile cu hash rămân immutable", () => {
    expect(headers).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable");
  });

  it("service worker-ul revalidează documentele și are versiune nouă", () => {
    expect(serviceWorker).toContain("cache: 'no-cache'");
    expect(serviceWorker).toContain("event.request.mode === 'navigate'");
    expect(serviceWorker).not.toContain("2026-04-18-1");
    expect(serviceWorker).not.toContain("2026-12-25-1");
  });
});
