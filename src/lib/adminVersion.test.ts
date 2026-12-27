import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractServiceWorkerStamp,
  formatAdminVersion,
  formatAdminVersionShort,
  shortCommit,
} from "./adminVersion";

// Marcajul de versiune din subsolul Admin: commit scurt + minutul buildului,
// ca o captură să dovedească ce bundle rulează telefonul (25.12.2026,
// checklistul invizibil în trei capturi deși era live în main).

describe("marcaj versiune Admin", () => {
  it("scurtează commitul la 7 caractere", () => {
    expect(shortCommit("9e4bf9ea4ba1af5d6dc1a3ba16caaea9e90601e3")).toBe("9e4bf9e");
    expect(shortCommit(" 72D6974 ")).toBe("72d6974");
  });

  it("nu inventează commit din valori invalide sau lipsă", () => {
    expect(shortCommit("")).toBe("");
    expect(shortCommit(null)).toBe("");
    expect(shortCommit(undefined)).toBe("");
    expect(shortCommit("dev")).toBe("");
    expect(shortCommit("necunoscut")).toBe("");
  });

  it("arată commitul scurt și minutul buildului", () => {
    expect(formatAdminVersion("9e4bf9ea4ba1", "2026-12-25 08:10")).toBe(
      "Versiune 9e4bf9e · build 2026-12-25 08:10 UTC",
    );
  });

  it("fără commit cunoscut arată doar buildul, fără commit fals", () => {
    expect(formatAdminVersion("", "2026-12-25 08:10")).toBe(
      "Versiune build 2026-12-25 08:10 UTC",
    );
  });

  it("în dev spune dev, cu commit dacă există", () => {
    expect(formatAdminVersion("47825d6ab89f", "dev")).toBe("Versiune 47825d6 · dev");
    expect(formatAdminVersion("", "dev")).toBe("Versiune dev");
  });

  it("forma scurtă pentru mobil arată doar commitul", () => {
    expect(formatAdminVersionShort("9e4bf9ea4ba1", "2026-12-25 08:10")).toBe(
      "Versiune 9e4bf9e",
    );
    expect(formatAdminVersionShort("47825d6ab89f", "dev")).toBe("Versiune 47825d6");
  });

  it("forma scurtă fără commit cunoscut arată buildul, fără commit fals", () => {
    expect(formatAdminVersionShort("", "2026-12-25 08:10")).toBe(
      "Versiune build 2026-12-25 08:10 UTC",
    );
    expect(formatAdminVersionShort("", "dev")).toBe("Versiune dev");
    expect(formatAdminVersionShort(null, undefined)).toBe("Versiune dev");
  });
});

describe("legătura marcajului în build și subsol", () => {
  const viteConfig = readFileSync(join(process.cwd(), "vite.config.ts"), "utf8");
  const viteEnv = readFileSync(join(process.cwd(), "src/vite-env.d.ts"), "utf8");
  const statusBar = readFileSync(
    join(process.cwd(), "src/components/admin/AdminStatusBar.tsx"),
    "utf8",
  );

  it("vite.config definește __APP_COMMIT__ din mediul de build sau git", () => {
    expect(viteConfig).toContain("__APP_COMMIT__");
    expect(viteConfig).toContain("GITHUB_SHA");
    expect(viteConfig).toContain("git rev-parse --short=7 HEAD");
  });

  it("tipul constantei e declarat", () => {
    expect(viteEnv).toContain("declare const __APP_COMMIT__: string;");
  });

  it("subsolul Admin randează marcajul, vizibil și pe mobil", () => {
    expect(statusBar).toContain("currentAdminVersion(swStamp)");
    expect(statusBar).toContain("data-admin-version");
    // Marcajul nu e ascuns pe mobil (fără hidden pe elementul lui; formele
    // scurtă/întreagă dinăuntru se comută cu sm:, elementul rămâne vizibil).
    const start = statusBar.lastIndexOf("<span", statusBar.indexOf("data-admin-version"));
    const markerOpen = statusBar.slice(start, statusBar.indexOf(">", start));
    expect(markerOpen).not.toContain("hidden");
  });

  it("marcajul stă în afara zonei derulabile a contoarelor", () => {
    // 25.12.2026: marcajul era ultimul element din rândul overflow-x-auto,
    // după cele 5 contoare, deci pe telefon cădea în afara ecranului și
    // lipsea din captură. Acum doar contoarele derulează (min-w-0 flex-1),
    // iar marcajul e frate cu zona derulabilă, fixat la dreapta.
    expect(statusBar).toContain("min-w-0 flex-1");
    const scrollStart = statusBar.indexOf("overflow-x-auto");
    const itemsStart = statusBar.indexOf("items.map");
    const markerStart = statusBar.indexOf("data-admin-version");
    expect(scrollStart).toBeGreaterThan(-1);
    expect(itemsStart).toBeGreaterThan(scrollStart);
    expect(markerStart).toBeGreaterThan(itemsStart);
    // Zona derulabilă se închide înaintea marcajului: marcajul nu mai e
    // înăuntrul ei, deci nu poate aluneca în afara ecranului la scroll.
    expect(statusBar).toContain("</div>\n        <span\n          data-admin-version");
    // Pe mobil se arată forma scurtă, pe ecrane mai mari textul întreg.
    expect(statusBar).toContain("currentAdminVersionShort(swStamp)");
    expect(statusBar).toContain('className="sm:hidden"');
    expect(statusBar).toContain('className="hidden sm:inline"');
  });
});

describe("stampul SW servit lângă marcaj", () => {
  it("extrage stampul din sursa servită a pwa-sw.js", () => {
    expect(
      extractServiceWorkerStamp("const SW_VERSION = '2026-12-26-1-012c3b8';"),
    ).toBe("2026-12-26-1-012c3b8");
    expect(extractServiceWorkerStamp("SW_VERSION='2026-12-26-1'")).toBe(
      "2026-12-26-1",
    );
  });

  it("nu inventează stamp din sursă fără SW_VERSION valid", () => {
    expect(extractServiceWorkerStamp("")).toBe("");
    expect(extractServiceWorkerStamp(null)).toBe("");
    expect(extractServiceWorkerStamp(undefined)).toBe("");
    expect(extractServiceWorkerStamp("<html>404</html>")).toBe("");
    expect(extractServiceWorkerStamp("const SW_VERSION = '';")).toBe("");
    expect(extractServiceWorkerStamp("const SW_VERSION = 'cu spații';")).toBe("");
  });

  it("arată commitul telefonului și stampul domeniului în același marcaj", () => {
    // Telefon rămas în urmă: commitul bundle-ului diferă de sufixul
    // stampului servit — diferența se vede din captură, fără diagnostic.
    expect(
      formatAdminVersion("4256efe", "2026-12-26 11:01", "2026-12-26-1-012c3b8"),
    ).toBe("Versiune 4256efe · build 2026-12-26 11:01 UTC · SW 2026-12-26-1-012c3b8");
    expect(formatAdminVersionShort("4256efe", "2026-12-26 11:01", "2026-12-26-1-012c3b8")).toBe(
      "Versiune 4256efe · SW 2026-12-26-1-012c3b8",
    );
  });

  it("stamp necitit sau invalid se arată ca SW ?, niciodată inventat", () => {
    expect(formatAdminVersionShort("012c3b8", "2026-12-26 12:13", null)).toBe(
      "Versiune 012c3b8 · SW ?",
    );
    expect(formatAdminVersion("012c3b8", "2026-12-26 12:13", "nu e stamp")).toBe(
      "Versiune 012c3b8 · build 2026-12-26 12:13 UTC · SW ?",
    );
  });

  it("fără stamp cerut, marcajul rămâne ca înainte", () => {
    expect(formatAdminVersionShort("012c3b8", "2026-12-26 12:13")).toBe(
      "Versiune 012c3b8",
    );
  });

  it("subsolul citește stampul servit no-store, prin bypass-ul build-check", () => {
    const statusBar = readFileSync(
      join(process.cwd(), "src/components/admin/AdminStatusBar.tsx"),
      "utf8",
    );
    expect(statusBar).toContain("/pwa-sw.js?build-check=");
    expect(statusBar).toContain('cache: "no-store"');
    expect(statusBar).toContain("extractServiceWorkerStamp");
    // Recitit la revenirea tabului în prim-plan, după un publish.
    expect(statusBar).toContain("visibilitychange");
  });
});
