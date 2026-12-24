import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

// 24 decembrie 2026: Adrian, pe telefon, tema întunecată — „Nu am butoane
// la rubricile astea”. Butoanele pașilor existau, dar conturul outline
// (border-border, 18% luminozitate pe fundal de 6%) era invizibil, iar
// rubricile de statistici erau casete statice, fără acțiune la apăsare.
describe("butoanele din Flux proprietari sunt vizibile și acționabile", () => {
  it("pașii au contur și fundal vizibile, nu doar outline transparent", () => {
    const flow = read("./OwnerFlowWorkspace.tsx");
    expect(flow).toContain("border-foreground/30 bg-card");
    expect(flow).toContain("border-primary bg-primary/15");
    expect(flow).toContain("onOpenStep={setActive}");
  });

  it("rubricile de clasificare sunt butoane către pasul potrivit", () => {
    const card = read("./AgencyClassifyStatusCard.tsx");
    expect(card.match(/onOpenStep\("contact"\)/g)).toHaveLength(2);
    expect(card.match(/onOpenStep\("verify"\)/g)).toHaveLength(1);
    expect(card).toContain("border-foreground/30 bg-secondary");
  });

  it("lista de verificat împarte interogarea cu antetul (14 vs 0 imposibil)", () => {
    const queue = read("./ProspectTriageQueue.tsx");
    expect(queue).toContain('needsPhone ? "needs-phone" : "review"');
    expect(queue).not.toContain("useState<TriageRow[]>([])");
  });

  // 24 decembrie 2026, seara: Adrian — „Butonul asta nu cred ca face ce
  // trebuie” (Necesită telefon 70). Cardul număra toate rândurile deschise
  // fără telefon normalizat, iar butonul deschidea lista nefiltrată de
  // verificare. Acum butonul deschide lista filtrată, iar numărul vine din
  // aceeași interogare ca lista.
  it("Necesită telefon deschide lista fără telefon, cu numărul din aceeași interogare", () => {
    const card = read("./AgencyClassifyStatusCard.tsx");
    expect(card).toContain('onOpenStep("verify", "needs-phone")');
    expect(card).toContain('queryKey: [...OWNER_FLOW_QUERY_KEY, "needs-phone"]');
    expect(card).not.toContain("s.needs_phone");
    const flow = read("./OwnerFlowWorkspace.tsx");
    expect(flow).toContain('next.set("filter", nextFilter)');
    const queue = read("./ProspectTriageQueue.tsx");
    expect(queue).toContain("fetchOwnerNeedsPhone()");
    expect(queue).toContain("isWhatsappCapable(normalizeRoPhone(row.phone_normalized || row.contact_phone))");
  });
});
