import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APPROVED_REFUSAL_CLOSINGS,
  APPROVED_REFUSAL_CLOSING_TEXTS,
  PUBLISH_REVOKE_NOT_PUBLISHED_ACK,
  firstContactWindowDecision,
  isApprovedRefusalClosing,
  isVerifiedAdminManual,
  makeBridgeDisposition,
} from "../../supabase/functions/_shared/waExitGuard";
import { twoStepOutboundDecision } from "../../supabase/functions/_shared/ownerTwoStepGuard";
import { TWO_STEP_OPT_OUT_CLOSING } from "../../supabase/functions/_shared/waOwnerOutreachTemplate";
import { autoReplyText, PUBLISH_REVOKE_ACK, quickReplyText } from "../../supabase/functions/_shared/waAutoReply";

// Închiderea ieșirilor (Adrian, 24 dec 2026, „PR gratuit de închidere a
// ieșirilor”): bridge Make gardat, client_inbound dezactivat, închiderea de
// refuz doi pași poate pleca o dată cu textul exact chiar cu DNC scris,
// manual doar cu Admin autentificat, contor luni–sâmbătă.
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const bridge = read("../../supabase/functions/make-agent-bridge/index.ts");
const sender = read("../../supabase/functions/wa-andrei-send/index.ts");
const autoGuard = read("../../supabase/functions/_shared/waAutoSendGuard.ts");
const migration = read(
  "../../supabase/migrations/20261224220000_contor-luni-sambata.sql",
);
const drizzleMigration = read(
  "../../drizzle/migrations/0245_apply_20261224220000_contor_luni_sambata.sql",
);

describe("închiderea de refuz: text exact, o singură dată, chiar cu DNC", () => {
  it("închiderea doi pași aprobată e recunoscută cu textul exact", () => {
    expect(APPROVED_REFUSAL_CLOSINGS.owner_two_step_optout)
      .toBe(TWO_STEP_OPT_OUT_CLOSING);
    expect(isApprovedRefusalClosing("owner_two_step_optout", TWO_STEP_OPT_OUT_CLOSING))
      .toBe(true);
    expect(twoStepOutboundDecision(
      { inTwoStepFlow: true, step2Sent: false },
      { kind: "owner_two_step_optout", text: TWO_STEP_OPT_OUT_CLOSING },
    )).toEqual({ allowed: true });
  });

  it("eticheta singură, cu alt text sau fără text, nu deschide poarta", () => {
    for (const text of [undefined, "", "Nu vă mai contactăm, dar mai întâi o ofertă…"]) {
      expect(isApprovedRefusalClosing("owner_two_step_optout", text)).toBe(false);
      expect(twoStepOutboundDecision(
        { inTwoStepFlow: true, step2Sent: false },
        { kind: "owner_two_step_optout", text },
      ).allowed).toBe(false);
    }
    expect(isApprovedRefusalClosing("quick_no", "alt text")).toBe(false);
    expect(isApprovedRefusalClosing("ai_reply", TWO_STEP_OPT_OUT_CLOSING)).toBe(false);
  });

  it("textele aprobate coincid cu sursele lor", () => {
    expect(APPROVED_REFUSAL_CLOSINGS.publish_revoke).toBe(PUBLISH_REVOKE_ACK);
    expect(isApprovedRefusalClosing("quick_stop", APPROVED_REFUSAL_CLOSINGS.quick_stop))
      .toBe(true);
  });

  it("retragerea primește confirmarea pe toate cele trei căi, publicat sau nu", () => {
    // RETRAG / „Nu” simplu / STOP × anunț eliminat / nepublicat: fiecare
    // pereche etichetă + text produsă de webhook e aprobată exact.
    for (const kind of ["publish_revoke", "quick_no", "quick_stop"]) {
      expect(isApprovedRefusalClosing(kind, PUBLISH_REVOKE_ACK), kind).toBe(true);
      expect(isApprovedRefusalClosing(kind, PUBLISH_REVOKE_NOT_PUBLISHED_ACK), kind).toBe(true);
    }
    expect(isApprovedRefusalClosing("quick_no", APPROVED_REFUSAL_CLOSINGS.quick_no)).toBe(true);
    expect(isApprovedRefusalClosing("quick_stop", APPROVED_REFUSAL_CLOSINGS.quick_stop)).toBe(true);
    // Negative: textul de retragere sub altă etichetă nu deschide poarta.
    expect(isApprovedRefusalClosing("ai_reply", PUBLISH_REVOKE_NOT_PUBLISHED_ACK)).toBe(false);
    expect(isApprovedRefusalClosing("owner_two_step_optout", PUBLISH_REVOKE_ACK)).toBe(false);
    expect(isApprovedRefusalClosing("publish_revoke", APPROVED_REFUSAL_CLOSINGS.quick_no)).toBe(false);
    // Producătorii reali de refuz generic (waAutoReply) sunt aprobați exact.
    const genericNo = quickReplyText("Nu, mulțumesc");
    expect(genericNo?.kind).toBe("quick_no");
    expect(isApprovedRefusalClosing(genericNo?.kind, genericNo?.text)).toBe(true);
    const genericStop = autoReplyText("STOP", null);
    expect(genericStop?.kind).toBe("quick_stop");
    expect(isApprovedRefusalClosing(genericStop?.kind, genericStop?.text)).toBe(true);
    // Textul primar al fiecărei etichete e în lista ei de texte aprobate.
    for (const [kind, text] of Object.entries(APPROVED_REFUSAL_CLOSINGS)) {
      expect(APPROVED_REFUSAL_CLOSING_TEXTS[kind], kind).toContain(text);
    }
  });

  it("webhook-ul folosește definiția unică a confirmării de nepublicat", () => {
    const webhook = read("../../supabase/functions/wa-andrei-webhook/index.ts");
    expect(webhook).toContain("PUBLISH_REVOKE_NOT_PUBLISHED_ACK");
    expect(webhook).not.toContain("Nu vă mai deranjăm și nu vă publicăm anunțul");
    // Poarta comună caută deja-trimisul printre toate textele aprobate.
    expect(autoGuard).toContain("APPROVED_REFUSAL_CLOSING_TEXTS");
    expect(autoGuard).toContain('.in("content", approvedTexts)');
  });

  it("poarta comună: excepția e înainte de DNC și nu se repetă", () => {
    const exceptionAt = autoGuard.indexOf("isApprovedRefusalClosing(opts.kind, opts.text)");
    const dncAt = autoGuard.indexOf('return { allowed: false, reason: "dnc" }');
    expect(exceptionAt).toBeGreaterThan(-1);
    expect(dncAt).toBeGreaterThan(exceptionAt);
    expect(autoGuard).toContain("refusal_closing_already_sent");
    // Fără conversație, garda doi pași tot se aplică (nu mai permite orb).
    const twoStepAt = autoGuard.indexOf("twoStepOutboundDecision(");
    const noConvAt = autoGuard.indexOf("if (!convIds.length) return { allowed: true };");
    expect(noConvAt).toBeGreaterThan(twoStepAt);
  });
});

describe("manual legat de autentificarea Admin", () => {
  it("flagul manual:true singur nu e dovadă de om", () => {
    expect(isVerifiedAdminManual({ manualFlag: true, adminUserId: null })).toBe(false);
    expect(isVerifiedAdminManual({ manualFlag: true, adminUserId: undefined })).toBe(false);
    // Service role / secret intern: userId zero, tot automat.
    expect(isVerifiedAdminManual({
      manualFlag: true,
      adminUserId: "00000000-0000-0000-0000-000000000000",
    })).toBe(false);
  });

  it("Admin uman autentificat e manual, cu sau fără flag", () => {
    expect(isVerifiedAdminManual({ manualFlag: true, adminUserId: "user-123" })).toBe(true);
    expect(isVerifiedAdminManual({ manualFlag: false, adminUserId: "user-123" })).toBe(true);
  });

  it("expeditorul derivă manualul din auth, nu din corpul cererii", () => {
    expect(sender).toContain("isVerifiedAdminManual({ manualFlag: body.manual, adminUserId })");
    expect(sender).not.toContain("const isAutomated = body.manual !== true");
    expect(sender).not.toContain("body.manual === true ?");
  });
});

describe("bridge Make gardat, client_inbound dezactivat", () => {
  it("politica rutelor", () => {
    expect(makeBridgeDisposition("client_inbound")).toBe("disabled");
    for (const a of ["agent_reply", "property_offer", "relay_lead", "offer_followup"]) {
      expect(makeBridgeDisposition(a), a).toBe("guarded");
    }
  });

  it("client_inbound răspunde 410 și handlerul vechi a dispărut", () => {
    expect(bridge).toContain("client_inbound_disabled");
    expect(bridge).not.toContain('if (action === "client_inbound")');
    expect(bridge).not.toContain("buildIntakeMessage");
  });

  it("agent_reply/property_offer trec prin poarta comună înainte de Meta", () => {
    const guardAt = bridge.indexOf('kind: offerProp ? "property_offer" : "agent_reply"');
    const sendAt = bridge.indexOf("const sent = await sendToMeta({", guardAt);
    expect(guardAt).toBeGreaterThan(-1);
    expect(sendAt).toBeGreaterThan(guardAt);
    // Șablonul arbitrar cerut de Make e gardat cu numele lui real.
    expect(bridge).toContain('kind: "agent_reply_template", template: tplName');
    // Pașii următori după ofertă reverifică DNC/refuzul/garda doi pași.
    expect(bridge).toContain('kind: "offer_followup", pairedFollowup: true');
  });

  it("relay_lead e gardat înainte de relay și de șablonul intro", () => {
    const guardAt = bridge.indexOf('kind: "relay_lead", template: introTemplate');
    const relayAt = bridge.indexOf('relayToMake("agent_lead_manual"', guardAt);
    expect(guardAt).toBeGreaterThan(-1);
    expect(relayAt).toBeGreaterThan(guardAt);
  });
});

describe("contor luni–sâmbătă, 09:00–19:00 Europe/Bucharest", () => {
  it("duminica e respinsă explicit, sâmbăta și lunea trec în fereastră", () => {
    // 24 dec 2026 e joi; 26 = sâmbătă, 27 = duminică, 28 = luni.
    expect(firstContactWindowDecision(new Date("2026-12-27T10:00:00+02:00")))
      .toEqual({ allowed: false, reason: "outside_sunday" });
    expect(firstContactWindowDecision(new Date("2026-12-26T10:00:00+02:00")))
      .toEqual({ allowed: true });
    expect(firstContactWindowDecision(new Date("2026-12-28T10:00:00+02:00")))
      .toEqual({ allowed: true });
    expect(firstContactWindowDecision(new Date("2026-12-28T08:59:00+02:00")))
      .toEqual({ allowed: false, reason: "outside_window" });
    expect(firstContactWindowDecision(new Date("2026-12-28T19:00:00+02:00")))
      .toEqual({ allowed: false, reason: "outside_window" });
  });

  it("migrarea SQL respinge duminica atomic și eșuează zgomotos fără ancoră", () => {
    expect(migration).toContain("EXTRACT(ISODOW FROM v_today) = 7");
    expect(migration).toContain("'outside_sunday'");
    expect(migration).toContain("claim_owner_first_contact");
    expect(migration).toContain("RAISE EXCEPTION");
    expect(drizzleMigration).toBe(migration);
  });
});
