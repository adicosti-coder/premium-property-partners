import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Defectul din capturi (25.12.2026): în „Optimizare Facebook & Instagram”
// eticheta (w-24) și butonul „Copiază” stăteau pe același rând cu textul,
// iar pe telefon textului îi rămânea o coloană îngustă, rupt pe verticală
// („Ap / art / a / m / en / t …”). Pe mobil câmpul se stivuiește: eticheta
// sus, textul pe toată lățimea, butonul sub el; rândul revine de la sm: în sus.
const panel = readFileSync(
  join(process.cwd(), "src/components/admin/SocialPostDraftsPanel.tsx"),
  "utf8",
);

describe("layout mobil Optimizare Facebook & Instagram", () => {
  it("câmpul se stivuiește pe mobil și revine pe rând de la sm:", () => {
    expect(panel).toContain(
      'className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start"',
    );
  });

  it("eticheta nu mai ia lățime fixă pe mobil", () => {
    expect(panel).toContain("sm:w-24 sm:shrink-0 sm:pt-2");
    expect(panel).not.toContain('className="w-24 shrink-0 pt-2');
  });

  it("textul ia toată lățimea pe mobil", () => {
    expect(panel).toContain('className="w-full min-w-0 sm:w-auto sm:flex-1"');
    expect(panel).not.toContain('className="min-w-0 flex-1"');
  });

  it("butonul Copiază stă sub text pe mobil, nu îl strânge", () => {
    expect(panel).toContain('className="min-h-12 shrink-0 self-start"');
  });
});
