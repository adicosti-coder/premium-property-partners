import { describe, expect, it } from "vitest";
import {
  deriveOwnerState, extractOwnerZoneCorrection, ownerZoneConflict,
  resolveOwnerZone, transitionOwnerState,
} from "../../supabase/functions/_shared/ownerStateMachine";
import { readFileSync } from "node:fs";

describe("mașina de stări unică per proprietar", () => {
  it("fluxul fericit: necontactat → pas1 → confirmat → pas2 → acord → publicat", () => {
    let s = transitionOwnerState("necontactat", "pas1_trimis");
    expect(s).toEqual({ ok: true, state: "pas1_trimis" });
    s = transitionOwnerState("pas1_trimis", "confirmare_disponibilitate");
    expect(s).toEqual({ ok: true, state: "confirmat" });
    s = transitionOwnerState("confirmat", "pas2_trimis");
    expect(s).toEqual({ ok: true, state: "pas2_trimis" });
    s = transitionOwnerState("pas2_trimis", "acord_publicare");
    expect(s).toEqual({ ok: true, state: "acord" });
    s = transitionOwnerState("acord", "publicat");
    expect(s).toEqual({ ok: true, state: "publicat" });
  });

  it("acordul NU contează după pasul 1 (confirmarea nu e acord)", () => {
    const t = transitionOwnerState("pas1_trimis", "acord_publicare");
    expect(t.ok).toBe(false);
    expect(t.state).toBe("pas1_trimis");
    expect(deriveOwnerState({ step1Sent: true, lastReplyKind: "consent" }))
      .toBe("pas1_trimis");
    expect(deriveOwnerState({ step1Sent: true, consentStatus: "granted" }))
      .toBe("pas1_trimis");
  });

  it("refuzul e terminal din orice stare activă", () => {
    for (const s of ["pas1_trimis", "confirmat", "pas2_trimis", "acord"] as const) {
      expect(transitionOwnerState(s, "refuz")).toEqual({ ok: true, state: "refuz" });
    }
    expect(transitionOwnerState("refuz", "pas1_trimis").ok).toBe(false);
    expect(transitionOwnerState("refuz", "pas2_trimis").ok).toBe(false);
    expect(deriveOwnerState({ step2Sent: true, doNotContact: true })).toBe("refuz");
  });

  it("derivarea unică din dovezi, cu priorități", () => {
    expect(deriveOwnerState({})).toBe("necontactat");
    expect(deriveOwnerState({ step1Sent: true })).toBe("pas1_trimis");
    expect(deriveOwnerState({ step1Sent: true, lastReplyKind: "confirm" })).toBe("confirmat");
    expect(deriveOwnerState({ step1Sent: true, step2Sent: true })).toBe("pas2_trimis");
    expect(deriveOwnerState({ step2Sent: true, lastReplyKind: "consent" })).toBe("acord");
    expect(deriveOwnerState({ step2Sent: true, lastReplyKind: "consent", published: true })).toBe("publicat");
    expect(deriveOwnerState({ step1Sent: true, manualHandoff: true })).toBe("preluare_manuala");
  });
});

describe("zona corectată de proprietar bate zona din anunț", () => {
  it("cazul Artmix Studio, fraza exactă", () => {
    expect(extractOwnerZoneCorrection(
      "Bună ziua. Apartamentul este în zona spitalului județean. Da, mai este valabil.",
    )).toBe("spitalului județean");
  });

  it("corecție explicită și lipsa corecției", () => {
    expect(extractOwnerZoneCorrection("Nu e în Centru, e în zona Iosefin.")).toBe("Iosefin");
    expect(extractOwnerZoneCorrection("Da, mai este valabil.")).toBeNull();
    expect(extractOwnerZoneCorrection("Cât costă în Centru?")).toBeNull();
  });

  it("prioritatea sursei: proprietar > complex > anunț", () => {
    expect(resolveOwnerZone({ ownerCorrectedZone: "spitalului județean", listingZone: "Centru" }))
      .toEqual({ zone: "spitalului județean", source: "proprietar" });
    expect(resolveOwnerZone({ complex: "City of Mara", listingZone: "Centru" }).source).toBe("complex");
    expect(resolveOwnerZone({ listingZone: "Centru" }).source).toBe("anunt");
  });

  it("mesajul care repetă zona greșită e conflict; corecția-continuare trece", () => {
    expect(ownerZoneConflict(
      "Revin la apartamentul de 2 camere din Centru, la închiriere.",
      "spitalului județean",
    )).toEqual({ conflict: true, mentionedZone: "Centru" });
    expect(ownerZoneConflict(
      "Aveți dreptate — apartamentul este în zona spitalului județean, nu în Centru. Corectez la noi.",
      "spitalului județean",
    )).toEqual({ conflict: false });
    expect(ownerZoneConflict("Îl putem publica în forma asta?", "spitalului județean"))
      .toEqual({ conflict: false });
  });
});

describe("legătura în poarta unică și webhook (gardă pe surse)", () => {
  const guard = readFileSync("supabase/functions/_shared/waAutoSendGuard.ts", "utf8");
  const webhook = readFileSync("supabase/functions/wa-andrei-webhook/index.ts", "utf8");

  it("poarta blochează conflictul de zonă și derivă starea unic", () => {
    expect(guard).toContain("ownerZoneConflict");
    expect(guard).toContain("deriveOwnerState");
    expect(guard).toContain("zone_correction_ignored");
  });

  it("webhook-ul salvează zona corectată și o folosește prioritar", () => {
    expect(webhook).toContain("extractOwnerZoneCorrection");
    expect(webhook).toContain("owner_flow_state");
    expect(webhook).toContain("resolveOwnerZone");
  });
});
