import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILD_RELOAD_RETRY_MS,
  buildReloadUrl,
  extractMainAsset,
  shouldReloadAfterChunkFailure,
  shouldReloadForBuild,
  stripBuildReloadParam,
} from "./buildUpdate";
import { stampServiceWorkerVersion } from "../../plugins/vite-stamp-service-worker";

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
    expect(sw).toContain("SW_VERSION = '2026-12-26-1'");
    expect(sw).not.toContain("2026-12-25-5'");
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
    expect(usePwa).toContain("window.setInterval(() => {");
  });
});

describe("stamp automat al service worker-ului la fiecare build", () => {
  it("adaugă identificatorul buildului la versiune, idempotent", () => {
    const source = "const SW_VERSION = '2026-12-26-1';";
    expect(stampServiceWorkerVersion(source, "1c540ac")).toBe(
      "const SW_VERSION = '2026-12-26-1-1c540ac';",
    );
    expect(stampServiceWorkerVersion("const SW_VERSION = '2026-12-26-1-1c540ac';", "1c540ac")).toBe(
      "const SW_VERSION = '2026-12-26-1-1c540ac';",
    );
    expect(() => stampServiceWorkerVersion("fără versiune", "1c540ac")).toThrow();
    expect(() => stampServiceWorkerVersion(source, " ")).toThrow();
  });

  it("pluginul e legat în build și verificarea ocolește cache-ul HTTP", () => {
    // 25.12.2026: domeniul servea încă SW -3 la 11:41 EET, după publish-ul
    // PR #199 (-4) — bump-ul manual ajunge cu un deployment întârziere, iar
    // publish-urile fără bump nu schimbau deloc fișierul. Stampul automat
    // face fiecare publish vizibil pentru tab-urile deschise.
    const viteConfig = readFileSync(join(process.cwd(), "vite.config.ts"), "utf8");
    expect(viteConfig).toContain("viteStampServiceWorker(swStamp)");
    const usePwa = readFileSync(join(process.cwd(), "src/hooks/usePWA.ts"), "utf8");
    expect(usePwa).toContain('updateViaCache: "none"');
  });
});

describe("un singur service worker, instalare care nu pică atomic", () => {
  it("push-ul folosește același worker ca PWA, nu /sw.js pe același scope", () => {
    // Două scripturi diferite pe scope-ul "/" se înlocuiesc reciproc:
    // abonarea la push muta controllerul pe /sw.js, iar înregistrarea
    // PWA verifica apoi scriptul greșit — publish-urile noi nu se mai
    // instalau în tab-ul acela.
    const push = readFileSync(
      join(process.cwd(), "src/hooks/usePushNotifications.ts"),
      "utf8",
    );
    expect(push).toContain("register('/pwa-sw.js'");
    expect(push).not.toContain("register('/sw.js')");
  });

  it("instalarea nu folosește cache.addAll atomic", () => {
    // addAll pică tot instalarea dacă un singur asset din shell eșuează;
    // worker-ul nou nu se activează, controllerchange nu se declanșează
    // și tab-ul deschis rămâne pe bundle-ul vechi la nesfârșit.
    const sw = readFileSync(join(process.cwd(), "public/pwa-sw.js"), "utf8");
    expect(sw).not.toContain("cache.addAll");
    expect(sw).toContain("Promise.allSettled");
  });

  it("watcher-ul verifică pathname-ul la fiecare check, nu la înregistrare", () => {
    // registerServiceWorker rulează o dată, la prima încărcare: un tab
    // deschis pe homepage și navigat în /admin în SPA nu primea watcher.
    const usePwa = readFileSync(join(process.cwd(), "src/hooks/usePWA.ts"), "utf8");
    const watcher = usePwa.slice(
      usePwa.indexOf("function watchForNewBuildInAdmin"),
      usePwa.indexOf("export async function registerServiceWorker"),
    );
    expect(watcher.indexOf("const check = async")).toBeGreaterThan(-1);
    expect(watcher.indexOf('pathname.startsWith("/admin")')).toBeGreaterThan(
      watcher.indexOf("const check = async"),
    );
  });
});

describe("tab Admin deschis direct, fără interacțiune (26.12.2026)", () => {
  // Captura de la 11:44 arăta tabelul vechi pe telefon deși domeniul
  // servea deja buildul nou: înregistrarea SW și watcher-ul porneau
  // doar după prima interacțiune, iar dacă interacțiunea venea după
  // publish, chunk-ul vechi usePWA putea lipsi și eșecul era tăcut.
  it("în Admin, PWA pornește la încărcare, nu după prima atingere", () => {
    const main = readFileSync(join(process.cwd(), "src/main.tsx"), "utf8");
    const adminStart = main.indexOf('window.location.pathname.startsWith("/admin")');
    const deferred = main.indexOf("const loadNonCritical");
    expect(adminStart).toBeGreaterThan(-1);
    expect(adminStart).toBeLessThan(deferred);
    expect(main).toContain("shouldReloadAfterChunkFailure");
    expect(main).toContain("admin-pwa-chunk-reloaded-at");
  });

  it("eșecul chunk-ului reîncarcă o dată, cu gardă limitată în timp", () => {
    const now = 2_000_000;
    expect(shouldReloadAfterChunkFailure(null, now)).toBe(true);
    expect(shouldReloadAfterChunkFailure(String(now), now)).toBe(false);
    expect(shouldReloadAfterChunkFailure(String(now - BUILD_RELOAD_RETRY_MS), now)).toBe(true);
    expect(shouldReloadAfterChunkFailure("nu-e-numar", now)).toBe(true);
  });

  it("reload-ul ocolește cache-ul documentului și parametrul se șterge", () => {
    const url = buildReloadUrl(
      "https://realtrust.ro/admin/flux-proprietari?step=verify",
      "/assets/index-AbC123.js",
    );
    expect(url).toContain("step=verify");
    expect(url).toContain("build-reload=index-AbC123.js");
    expect(stripBuildReloadParam(url)).toBe(
      "https://realtrust.ro/admin/flux-proprietari?step=verify",
    );
    expect(stripBuildReloadParam("https://realtrust.ro/admin")).toBeNull();
    const usePwa = readFileSync(join(process.cwd(), "src/hooks/usePWA.ts"), "utf8");
    expect(usePwa).toContain("window.location.replace(buildReloadUrl(");
    expect(usePwa).toContain("stripBuildReloadParam(window.location.href)");
    // Înregistrarea dublă (Admin la încărcare + loader amânat) nu
    // stivuiește watcher-e și listenere.
    expect(usePwa).toContain("serviceWorkerRegistrationStarted");
  });
});
