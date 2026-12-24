import { describe, expect, it } from "vitest";
import {
  hasOutboundAfterLeadCreated,
  isLeadHandledByAutomation,
  leadNotificationState,
  ownerTwoStepLeadState,
} from "./leadNotificationPolicy";

describe("lead notification reflects the two-step state", () => {
  it("stamps step 2 queued on a confirmed first reply", () => {
    const state = ownerTwoStepLeadState("owner_two_step2", "2026-12-21T08:27:00.000Z");
    expect(state).toEqual({
      first_reply: "confirm",
      step2_queued: true,
      refusal: false,
      at: "2026-12-21T08:27:00.000Z",
    });
    const notif = leadNotificationState({ owner_two_step: state });
    expect(notif.handled).toBe(true);
    expect(notif.crmStatus).toBe("contactat");
    expect(notif.heading).not.toContain("Necontactat");
    expect(notif.subline).not.toContain("primele 5 minute");
    expect(isLeadHandledByAutomation({ owner_two_step: state })).toBe(true);
  });

  it("stamps a refusal as definitively stopped, never to contact", () => {
    const state = ownerTwoStepLeadState("owner_two_step_optout", "2026-12-21T08:27:00.000Z");
    const notif = leadNotificationState({ owner_two_step: state });
    expect(notif.handled).toBe(true);
    expect(notif.crmStatus).toBe("pierdut");
    expect(notif.subline).toContain("Nu îl contacta");
    expect(isLeadHandledByAutomation({ owner_two_step: state })).toBe(true);
  });

  it("keeps the standard new-lead alert when automation has not taken over", () => {
    for (const kind of [null, undefined, "intake", "owner_outreach_question", "friendly_greeting"]) {
      expect(ownerTwoStepLeadState(kind, "2026-12-21T08:27:00.000Z")).toBeNull();
    }
    for (const sim of [null, undefined, {}, { owner_two_step: { step2_queued: false, refusal: false } }]) {
      const notif = leadNotificationState(sim as Record<string, unknown> | null | undefined);
      expect(notif.handled).toBe(false);
      expect(notif.crmStatus).toBe("nou_necontactat");
      expect(notif.heading).toBe("Lead nou — Nou / Necontactat");
      expect(isLeadHandledByAutomation(sim as Record<string, unknown> | null | undefined)).toBe(false);
    }
  });
});

describe("reminderul de necontactat după outbound", () => {
  it("outbound după răspunsul proprietarului = lead contactat, fără reminder", () => {
    // Cazul Artmix Studio, 24 dec 2026: lead creat la răspuns, răspunsul
    // automat a plecat secunde mai târziu, reminderul a spus „necontactat”.
    expect(hasOutboundAfterLeadCreated(
      ["2026-12-24T13:33:58.000Z"], "2026-12-24T13:33:36.000Z",
    )).toBe(true);
  });

  it("outbound-ul de dinainte (șablonul de prim contact) nu oprește reminderul", () => {
    expect(hasOutboundAfterLeadCreated(
      ["2026-12-24T13:30:08.000Z"], "2026-12-24T13:33:36.000Z",
    )).toBe(false);
    expect(hasOutboundAfterLeadCreated([], "2026-12-24T13:33:36.000Z")).toBe(false);
    expect(hasOutboundAfterLeadCreated([null, undefined, "nu-e-data"], "2026-12-24T13:33:36.000Z")).toBe(false);
    expect(hasOutboundAfterLeadCreated(["2026-12-24T13:33:58.000Z"], null)).toBe(false);
  });
});
