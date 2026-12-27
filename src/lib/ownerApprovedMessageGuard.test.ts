import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isApprovedOwnerMessage,
  OWNER_APPROVED_MESSAGE_KIND,
  twoStepOutboundDecision,
} from "../../supabase/functions/_shared/ownerTwoStepGuard";
import { waDecisionReasonRo } from "../../supabase/functions/_shared/waDecisionLog";

// Prevenție (Valentina Petrica, 27 dec 2026): continuarea cu text exact
// aprobat de Adrian a fost blocată de limita de ritm (un singur mesaj
// automat per inbound), iar în Admin → Discuții nu exista câmp de scriere
// unde Adrian s-o lipească manual. Reguli: ruta aprobată e exceptată DOAR
// de la ritm (DNC/refuz/zona corectată/garda doi pași/intro rămân), același
// text o singură dată, jurnal; câmpul de scriere mobil trimite ca Admin
// autentificat, manual verificat server-side.
const APPROVED_TEXT =
  "Bună ziua! Rămânem, cum ați spus, pe închiriere clasică la 500 €. " +
  "Îl publicăm gratuit pe realtrust.ro în forma aceasta? Și când v-ar fi " +
  "potrivit să trecem scurt pe la apartament, luni sau marți?";

describe("mesajul aprobat de Adrian", () => {
  it("textul exact, fără butoane, trece forma aprobată", () => {
    expect(isApprovedOwnerMessage({
      kind: OWNER_APPROVED_MESSAGE_KIND, text: APPROVED_TEXT,
    })).toBe(true);
  });

  it("eticheta singură, butoanele sau altă etichetă nu trec", () => {
    expect(isApprovedOwnerMessage({ kind: OWNER_APPROVED_MESSAGE_KIND })).toBe(false);
    expect(isApprovedOwnerMessage({
      kind: OWNER_APPROVED_MESSAGE_KIND, text: "  ",
    })).toBe(false);
    expect(isApprovedOwnerMessage({
      kind: OWNER_APPROVED_MESSAGE_KIND, text: APPROVED_TEXT,
      buttons: [{ id: "da", title: "DA, publicați" }],
    })).toBe(false);
    expect(isApprovedOwnerMessage({
      kind: "ai_reply", text: APPROVED_TEXT,
    })).toBe(false);
  });

  it("în fluxul doi pași, înainte de pasul 2, rămâne blocat (doar ritmul e exceptat)", () => {
    expect(twoStepOutboundDecision(
      { inTwoStepFlow: true, step2Sent: false },
      { kind: OWNER_APPROVED_MESSAGE_KIND, text: APPROVED_TEXT },
    ).allowed).toBe(false);
    expect(twoStepOutboundDecision(
      { inTwoStepFlow: false, step2Sent: false },
      { kind: OWNER_APPROVED_MESSAGE_KIND, text: APPROVED_TEXT },
    )).toEqual({ allowed: true });
  });

  it("motivele de blocare sunt în română", () => {
    expect(waDecisionReasonRo("approved_message_already_sent")).toContain("nu se repetă");
    expect(waDecisionReasonRo("approved_message_not_approved_shape")).toContain("blocat");
  });
});

describe("cablarea rutelor (poartă, trimitere, câmp de scriere)", () => {
  const read = (rel: string) =>
    readFileSync(new URL(rel, import.meta.url), "utf8");

  it("poarta comună exceptează doar ritmul și blochează duplicatul exact", () => {
    const guard = read("../../supabase/functions/_shared/waAutoSendGuard.ts");
    expect(guard).toContain("approved_message_already_sent");
    expect(guard).toContain("!isApprovedMessage && !(inboundAt > lastAutoAt)");
    // DNC și refuzul rămân înaintea excepției de ritm.
    expect(guard.indexOf('reason: "dnc"')).toBeLessThan(
      guard.indexOf("approved_message_already_sent"));
    expect(guard.indexOf('reason: "owner_refused"')).toBeLessThan(
      guard.indexOf("approved_message_already_sent"));
  });

  it("ruta aprobată are intrare dedicată, jurnal și rezervare separată", () => {
    const adminSend = read("../../supabase/functions/wa-admin-send-text/index.ts");
    expect(adminSend).toContain("OWNER_APPROVED_MESSAGE_KIND");
    expect(adminSend).toContain("auto_kind: OWNER_APPROVED_MESSAGE_KIND");
    const send = read("../../supabase/functions/wa-andrei-send/index.ts");
    expect(send).toContain("auto:${OWNER_APPROVED_MESSAGE_KIND}:${conversationId}:${body.text");
    expect(send).toContain("logWaDecision");
  });

  it("Discuții are câmp de scriere mobil, sub fir, cu starea ferestrei", () => {
    const threads = read("../components/admin/WhatsappThreads.tsx");
    expect(threads).toContain('aria-label="Scrie un mesaj WhatsApp"');
    expect(threads).toContain("Scrie sau lipește mesajul aici");
    expect(threads).toContain('supabase.functions.invoke("wa-andrei-send"');
    expect(threads).toContain("manual: true");
    expect(threads).toContain("window_expires_at");
    expect(threads).toContain("Trimite mesajul");
    // Câmpul e în afara zonei derulabile a mesajelor (vizibil pe mobil).
    expect(threads.indexOf("Scrie un mesaj WhatsApp")).toBeGreaterThan(
      threads.indexOf("steps.trailing.map(renderStep)"));
  });
});
