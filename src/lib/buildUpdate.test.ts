import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUILD_RELOAD_RETRY_MS, extractMainAsset, shouldReloadForBuild } from "./buildUpdate";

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

  it("reîncarcă când buildul servit diferă, cu gardă limitată în timp", () => {
    const now = 1_000_000;
    expect(shouldReloadForBuild("/assets/index-old.js", "/assets/index-new.js", null, now)).toBe(true);
    // Reload recent pentru același build: nu intră în buclă.
    expect(
      shouldReloadForBuild("/assets/index-old.js", "/assets/index-new.js", `/assets/index-new.js@${now}`, now),
    ).toBe(false);
    // Reload-ul a aterizat pe documentul vechi în timpul propagării
    // (25.12.2026, marcajul arăta PR #195 după publish-ul PR #196):
    // după fereastră se reîncearcă, nu se renunță pe toată sesiunea.
    expect(
      shouldReloadForBuild(
        "/assets/index-old.js",
        "/assets/index-new.js",
        `/assets/index-new.js@${now - BUILD_RELOAD_RETRY_MS}`,
        now,
      ),
    ).toBe(true);
    // Formatul vechi, fără moment, nu blochează definitiv.
    expect(
      shouldReloadForBuild("/assets/index-old.js", "/assets/index-new.js", "/assets/index-new.js", now),
    ).toBe(true);
    expect(shouldReloadForBuild("/assets/index-new.js", "/assets/index-new.js", null, now)).toBe(false);
    expect(shouldReloadForBuild(null, "/assets/index-new.js", null, now)).toBe(false);
    expect(shouldReloadForBuild("/assets/index-old.js", null, null, now)).toBe(false);
  });

  it("verificarea e legată în înregistrarea PWA, doar în Admin", () => {
    const usePwa = readFileSync(join(process.cwd(), "src/hooks/usePWA.ts"), "utf8");
    expect(usePwa).toContain("watchForNewBuildInAdmin()");
    expect(usePwa).toContain('pathname.startsWith("/admin")');
    expect(usePwa).toContain("build-check=${Date.now()}");
    expect(usePwa).toContain("void check();");
    expect(usePwa).toContain("shouldReloadForBuild(current, served, already)");
  });
});

describe("tranziția tab-urilor rămase pe bundle vechi", () => {
  it("service worker-ul are versiune nouă, ca tab-ul fără watcher să se reîncarce", () => {
    const sw = readFileSync(join(process.cwd(), "public/pwa-sw.js"), "utf8");
    expect(sw).toContain("SW_VERSION = '2026-12-25-4'");
    expect(sw).not.toContain("2026-12-25-3");
    // Verificarea de build ocolește cache-ul shell-ului.
    expect(sw).toContain("url.searchParams.has('build-check')");
  });

  it("listenerul controllerchange e atașat înainte de update, fără cursă pierdută", () => {
    const usePwa = readFileSync(join(process.cwd(), "src/hooks/usePWA.ts"), "utf8");
    // 25.12.2026: telefonul a rămas pe bundle-ul pre-watcher deși
    // PR #198 era publicat — listenerul atașat după await update()
    // pierde controllerchange-ul tras în timpul update-ului, iar
    // verificarea doar la focus nu pornește cât tab-ul e privit.
    expect(usePwa.indexOf('addEventListener("controllerchange"')).toBeGreaterThan(-1);
    expect(usePwa.indexOf('addEventListener("controllerchange"')).toBeLessThan(
      usePwa.indexOf("await registration.update()"),
    );
    expect(usePwa.indexOf('addEventListener("updatefound"')).toBeLessThan(
      usePwa.indexOf("await registration.update()"),
    );
    expect(usePwa).toContain('document.addEventListener("visibilitychange"');
    expect(usePwa).toContain("window.setInterval(checkForUpdate, 20_000)");
  });
});
