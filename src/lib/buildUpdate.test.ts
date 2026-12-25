import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractMainAsset, shouldReloadForBuild } from "./buildUpdate";

// 25.12.2026: marcajul de versiune (PR #194/#195) lipsea din captura de
// pe telefon deși era publicat — tab-ul Admin deschis rula bundle-ul
// anterior, pentru că fișierul service worker nu se schimbase de la
// PR #191, deci niciun controllerchange nu declanșa reîncărcarea.
describe("detecție build nou în tab Admin deschis", () => {
  it("extrage asset-ul principal din documentul servit", () => {
    expect(
      extractMainAsset('<script type="module" src="/assets/index-AbC123.js"></script>'),
    ).toBe("/assets/index-AbC123.js");
    expect(extractMainAsset("<html>fără script</html>")).toBeNull();
  });

  it("reîncarcă o singură dată când buildul servit diferă", () => {
    expect(shouldReloadForBuild("/assets/index-old.js", "/assets/index-new.js", null)).toBe(true);
    expect(
      shouldReloadForBuild("/assets/index-old.js", "/assets/index-new.js", "/assets/index-new.js"),
    ).toBe(false);
    expect(shouldReloadForBuild("/assets/index-new.js", "/assets/index-new.js", null)).toBe(false);
    expect(shouldReloadForBuild(null, "/assets/index-new.js", null)).toBe(false);
    expect(shouldReloadForBuild("/assets/index-old.js", null, null)).toBe(false);
  });

  it("verificarea e legată în înregistrarea PWA, doar în Admin", () => {
    const usePwa = readFileSync(join(process.cwd(), "src/hooks/usePWA.ts"), "utf8");
    expect(usePwa).toContain("watchForNewBuildInAdmin()");
    expect(usePwa).toContain('pathname.startsWith("/admin")');
    expect(usePwa).toContain('fetch("/index.html", { cache: "no-store" })');
    expect(usePwa).toContain("shouldReloadForBuild(current, served, already)");
  });
});
