import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Auditul ecranelor Admin (25.12.2026) a găsit două cazuri-limită în
// VoiceAgentBatchCalling: rândul etichetă/valoare cu coloană fixă de 120px
// (valoarea primea cam jumătate de ecran pe mobil) și grila „Înainte / După”
// în două coloane cu text mono fără break-words (valorile lungi puteau depăși
// coloana). Pe mobil ambele se stivuiesc; rândul/grila revin de la sm: în sus.
const panel = readFileSync(
  join(process.cwd(), "src/components/admin/VoiceAgentBatchCalling.tsx"),
  "utf8",
);

describe("layout mobil VoiceAgentBatchCalling", () => {
  it("rândul etichetă/valoare se stivuiește pe mobil, coloana fixă revine la sm:", () => {
    expect(panel).toContain(
      'className="grid grid-cols-1 gap-0.5 sm:grid-cols-[120px_1fr] sm:gap-3 border-b pb-1"',
    );
    expect(panel).not.toContain('className="grid grid-cols-[120px_1fr] gap-3');
  });

  it("valoarea e aliniată la stânga pe mobil, la dreapta de la sm:", () => {
    expect(panel).toContain("font-medium sm:text-right break-words");
    expect(panel).not.toContain("font-medium text-right break-words");
  });

  it("„Înainte / După” se stivuiesc pe mobil, două coloane de la sm:", () => {
    expect(panel).toContain(
      'className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1"',
    );
    expect(panel).not.toContain('className="grid grid-cols-2 gap-2 mt-1"');
  });

  it("textul mono din „Înainte / După” rupe cuvintele lungi", () => {
    expect(panel).toContain(
      'className="font-mono whitespace-pre-wrap break-words min-w-0 bg-destructive/5 p-1 rounded"',
    );
    expect(panel).toContain(
      'className="font-mono whitespace-pre-wrap break-words min-w-0 bg-emerald-500/5 p-1 rounded"',
    );
  });
});
