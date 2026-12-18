import { describe, expect, it } from "vitest";
import {
  automationSkip, automationWindowOpen, bucharestDayStartUtc, countPendingLessonProposals, dailyCapReached,
  dailyOutreachReportText, firstContactGateDecision, isCompleteListing, isFirstContactSource,
  nextAutomationSendAt, parseAutomationSwitch,
} from "../../supabase/functions/_shared/ownerOutreachAutomation";

const now = new Date("2026-12-17T10:00:00Z"); // 12:00 ora României
const complete = {
  seller_type: "privat", lead_score: 80, agency_suspicion_score: 10,
  phone_normalized: "0724000000", price: 90000, size: 51, rooms: 2,
  zone: "Lipovei", images: ["x"], outreach_status: null,
  published_at: "2026-12-16T10:00:00Z", created_at: "2026-12-16T10:00:00Z",
};

describe("ownerOutreachAutomation", () => {
  it("comutatorul e fail-closed: doar valoarea explicită de pornire deschide", () => {
    expect(parseAutomationSwitch("enabled")).toBe(true);
    expect(parseAutomationSwitch('{"enabled":true}')).toBe(true);
    expect(parseAutomationSwitch({ enabled: true })).toBe(true);
    expect(parseAutomationSwitch("disabled")).toBe(false);
    expect(parseAutomationSwitch("true")).toBe(false);
    expect(parseAutomationSwitch(null)).toBe(false);
    expect(parseAutomationSwitch(undefined)).toBe(false);
    expect(parseAutomationSwitch({ enabled: "true" })).toBe(false);
  });

  it("fereastra aprobată e 09:00–19:00 ora României", () => {
    expect(automationWindowOpen(new Date("2026-12-17T06:59:00Z"))).toBe(false); // 08:59
    expect(automationWindowOpen(new Date("2026-12-17T07:00:00Z"))).toBe(true); // 09:00
    expect(automationWindowOpen(new Date("2026-12-17T16:59:00Z"))).toBe(true); // 18:59
    expect(automationWindowOpen(new Date("2026-12-17T17:00:00Z"))).toBe(false); // 19:00
    expect(nextAutomationSendAt(new Date("2026-12-17T17:00:00Z")).toISOString()).toBe("2026-12-18T07:05:00.000Z");
    expect(bucharestDayStartUtc(now).toISOString()).toBe("2026-12-16T22:00:00.000Z");
  });

  it("doar anunțuri complete de la proprietari verificați pot primi mesajul", () => {
    expect(isCompleteListing(complete)).toBe(true);
    expect(automationSkip(complete, now)).toBeNull();
    // Relaxare 17 dec 2026: fotografiile și zona nu mai blochează mesajul.
    expect(isCompleteListing({ ...complete, images: [], zone: null })).toBe(true);
    expect(automationSkip({ ...complete, images: [], zone: null }, now)).toBeNull();
    expect(automationSkip({ ...complete, size: null }, now)).toBe("incomplete");
    expect(automationSkip({ ...complete, rooms: null }, now)).toBe("incomplete");
    expect(automationSkip({ ...complete, price: null }, now)).toBe("incomplete");
    expect(automationSkip({ ...complete, seller_type: "de_verificat" }, now)).toBe("not_private");
    expect(automationSkip({ ...complete, agency_suspicion_score: 85 }, now)).toBe("blocked_agency");
    expect(automationSkip({ ...complete, agency_suspicion_score: 84 }, now)).toBeNull();
    expect(automationSkip({ ...complete, outreach_status: "whatsapp_sent" }, now)).toBe("already_contacted");
  });

  it("capul zilnic de 10 numără trimisele plus cele din coadă", () => {
    expect(dailyCapReached(9, 0)).toBe(false);
    expect(dailyCapReached(9, 1)).toBe(true);
    expect(dailyCapReached(10, 0)).toBe(true);
    expect(dailyCapReached(0, 0)).toBe(false);
  });

  it("contorul comun acoperă toate căile de prim contact, nu reamintirile", () => {
    for (const source of ["owner_outreach_auto", "scraper", "auto_import", "auto_score", "publish_consent_request"]) {
      expect(isFirstContactSource(source)).toBe(true);
      expect(firstContactGateDecision({ source, sentToday: 9, now })).toBeNull();
      expect(firstContactGateDecision({ source, sentToday: 10, now })).toBe("daily_cap");
      expect(firstContactGateDecision({ source, sentToday: 0, alreadyContacted: true, now })).toBe("already_contacted");
      expect(firstContactGateDecision({ source, sentToday: 0, now: new Date("2026-12-17T17:00:00Z") })).toBe("outside_window"); // 19:00
      expect(firstContactGateDecision({ source, sentToday: 0, now: new Date("2026-12-17T06:59:00Z") })).toBe("outside_window"); // 08:59
    }
    for (const source of ["followup", "followup2", "owner_recontact", "estimate_followup", "publish_consent_reminder", "andrei_followup"]) {
      expect(isFirstContactSource(source)).toBe(false);
      expect(firstContactGateDecision({ source, sentToday: 99, alreadyContacted: true, now })).toBeNull();
    }
  });

  it("raportul zilnic spune starea comutatorului, trimisele și răspunsurile", () => {
    const text = dailyOutreachReportText({
      enabled: true, sentYesterday: 7, repliesYesterday: 3, consentsYesterday: 2,
      declinesYesterday: 1, pendingLessons: 4, queuedNow: 0, failedYesterday: 0,
    });
    expect(text).toContain("PORNITĂ");
    expect(text).toContain("Trimise: 7 din maximum 10/zi");
    expect(text).toContain("Răspunsuri primite: 3");
    expect(text).toContain("Acorduri de preluare: 2");
    expect(text).toContain("Refuzuri: 1");
    expect(text).toContain("Lecții propuse de audit, în așteptarea aprobării: 4");
  });

  it("numărătoarea lecțiilor include doar auditul conversațiilor, nu colectarea/Make", () => {
    expect(countPendingLessonProposals([
      { proposed_value: { scope: "whatsapp" } },
      { proposed_value: { scope: "wa_objection" } },
      { proposed_value: { scope: "site_chat" } },
      { proposed_value: { scope: "market" } },
      { proposed_value: {} },
      { proposed_value: null },
      {},
    ])).toBe(3);
    expect(countPendingLessonProposals([])).toBe(0);
    expect(countPendingLessonProposals(null)).toBe(0);
  });
});
