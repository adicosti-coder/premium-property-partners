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
    expect(card).toContain('onOpenStep("contact", "eligible")');
    expect(card).toContain('onOpenStep("contact", "ready-first-message")');
    expect(card).toContain('onOpenStep("verify", "to-classify")');
    expect(card).toContain('onOpenStep("verify", "needs-phone")');
    expect(card).toContain("border-foreground/30 bg-secondary");
  });

  it("lista de verificat împarte interogarea cu antetul (14 vs 0 imposibil)", () => {
    const queue = read("./ProspectTriageQueue.tsx");
    expect(queue).toContain('needsPhone ? "needs-phone" : toClassify ? "to-classify" : "review"');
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

  // 24 decembrie 2026, seara: aceeași boală la celelalte trei rubrici —
  // „Eligibili 42” și „Gata de primul mesaj 4” deschideau lista manuală
  // Contactează (altă definiție), „De clasificat 0” deschidea Verifică
  // nefiltrat. Acum fiecare buton deschide lista exactă pe care o numără,
  // cu numărul din aceeași interogare, ca „Necesită telefon” din PR #176.
  it("Eligibili, Gata de primul mesaj și De clasificat deschid listele exacte numărate", () => {
    const card = read("./AgencyClassifyStatusCard.tsx");
    expect(card).toContain('queryKey: [...OWNER_FLOW_QUERY_KEY, "eligible"]');
    expect(card).toContain('queryKey: [...OWNER_FLOW_QUERY_KEY, "ready-first-message"]');
    expect(card).toContain('queryKey: [...OWNER_FLOW_QUERY_KEY, "to-classify"]');
    // Numărătorile largi ale RPC-ului nu mai ajung în card.
    expect(card).not.toContain("s.eligible");
    expect(card).not.toContain("s.pending_with_phone");
    expect(card).not.toContain("≤ 14 zile");
    const flow = read("./OwnerFlowWorkspace.tsx");
    expect(flow).toContain('filterParam === "eligible" || filterParam === "ready-first-message"');
    expect(flow).toContain('filterParam === "needs-phone" || filterParam === "to-classify"');
    const queue = read("./ProspectTriageQueue.tsx");
    expect(queue).toContain("fetchOwnerToClassify()");
    const panel = read("./OwnerContactPanel.tsx");
    expect(panel).toContain("fetchOwnerEligible");
    expect(panel).toContain("fetchOwnerReadyFirstMessage");
    // Lista rubricilor e de consultare: fără trimitere manuală către
    // proprietari deja contactați din „Eligibili”.
    const rubricList = panel.slice(panel.indexOf("function ClassifyRubricList"), panel.indexOf("function ManualContactPanel"));
    expect(rubricList).not.toContain("logAndOpen");
    expect(rubricList).not.toContain("sendEmail");
  });

  // 24 decembrie 2026, seara: Bran și Artmix au răspuns, ferestrele de
  // 24 de ore expirau a doua zi dimineață, dar în Flux proprietari nu se
  // vedea nicăieri. Pasul „Răspunsuri” arată conversațiile cu fereastra
  // deschisă, ordonate după expirare, cu ultimul mesaj și timp rămas.
  it("pasul Răspunsuri arată ferestrele de 24 de ore ordonate după expirare", () => {
    const flow = read("./OwnerFlowWorkspace.tsx");
    expect(flow).toContain('"replies"');
    expect(flow).toContain("4. Răspunsuri");
    expect(flow).toContain("OWNER_REPLIES_QUERY_KEY");
    const panel = read("./OwnerRepliesPanel.tsx");
    expect(panel).toContain("openOwnerReplies");
    expect(panel).toContain("remainingLabel");
    expect(panel).toContain("hub-whatsapp?section=instrumente&view=whatsapp-threads&conversation=${r.id}");
    // Doar citire: panoul nu trimite mesaje.
    expect(panel).not.toContain("wa-admin-send");
    expect(panel).not.toContain(".insert(");
  });
});
