import { describe, expect, it } from "vitest";
import {
  canVoiceCallAfterInterestedReply,
  countStep1SentToday,
  deriveTwoStepState,
  isEligibleToContactToday,
  type TwoStepMessageRow,
  type TwoStepQueueRow,
} from "./prospectTwoStepState";

// Pachetul 1–6 (Adrian, 22 dec 2026): pagina de proprietari arată starea
// în doi pași, pragul de contact > 60 și blocarea agenției la 85+.
const NOW = new Date("2026-12-22T12:00:00+02:00").getTime();

const queue = (patch: Partial<TwoStepQueueRow>): TwoStepQueueRow => ({
  prospect_listing_id: "p1",
  template_name: "outreach_disponibilitate_v1",
  status: "sent",
  sent_at: "2026-12-21T10:15:00+02:00",
  delivered_at: "2026-12-21T10:15:30+02:00",
  read_at: "2026-12-21T10:20:00+02:00",
  replied_at: null,
  created_at: "2026-12-21T10:15:00+02:00",
  ...patch,
});

const msg = (patch: Partial<TwoStepMessageRow>): TwoStepMessageRow => ({
  direction: "inbound",
  content: "da, mai este valabil",
  button_title: null,
  read_at: null,
  created_at: "2026-12-21T10:27:00+02:00",
  ...patch,
});

describe("starea în doi pași", () => {
  it("pasul 1 citit, răspuns, pasul 2 trimis și citit", () => {
    const s = deriveTwoStepState(
      [queue({ replied_at: "2026-12-21T10:27:00+02:00" })],
      [
        msg({}),
        msg({
          direction: "outbound",
          content: "Mulțumesc pentru răspuns! Mă numesc Andrei… să o preluăm gratuit…",
          created_at: "2026-12-21T10:27:11+02:00",
          read_at: "2026-12-21T10:40:00+02:00",
        }),
      ],
      { now: NOW },
    );
    expect(s.step1Status).toBe("citit");
    expect(s.repliedAt).toBe("2026-12-21T10:27:00+02:00");
    expect(s.step2ReadAt).toBe("2026-12-21T10:40:00+02:00");
    expect(s.needsReply).toBe(false);
    expect(s.nextAction).toContain("Pasul 2 citit");
  });

  it("butonul de refuz oprește definitiv", () => {
    const s = deriveTwoStepState(
      [queue({})],
      [msg({ content: "Nu doresc", button_title: "Nu doresc" })],
      { now: NOW },
    );
    expect(s.buttonPressed).toBe("Nu doresc");
    expect(s.refused).toBe(true);
    expect(s.nextAction).toContain("Oprit definitiv");
  });

  it("fereastra de 24 de ore expiră curând și cere răspuns", () => {
    const s = deriveTwoStepState(
      [queue({ sent_at: "2026-12-22T06:00:00+02:00", created_at: "2026-12-22T06:00:00+02:00" })],
      [msg({ created_at: "2026-12-21T15:00:00+02:00" })],
      { now: NOW },
    );
    expect(s.windowOpen).toBe(true);
    expect(s.windowExpiringSoon).toBe(true);
    expect(s.needsReply).toBe(true);
  });

  it("fără contact anterior: de contactat cu pasul 1", () => {
    const s = deriveTwoStepState([], [], { now: NOW });
    expect(s.step1Status).toBe("netrimis");
    expect(s.nextAction).toBe("De contactat cu pasul 1");
  });
});

describe("eligibil de contactat azi", () => {
  const base = {
    isAgency: false,
    agencySuspicionScore: 40,
    leadScore: 75,
    score: null,
    hasPhone: true,
    isActive: true,
    price: 90000,
    size: 55,
    zone: "Lipovei",
    doNotCall: false,
    lifecycleStatus: "new",
    step1SentAt: null,
  };
  it("scor > 60, complet, proprietar: eligibil", () => {
    expect(isEligibleToContactToday(base)).toBe(true);
  });
  it("scor 60 sau mai mic: neeligibil", () => {
    expect(isEligibleToContactToday({ ...base, leadScore: 60 })).toBe(false);
  });
  it("agenție la 85+: blocat, chiar cu scor mare", () => {
    expect(isEligibleToContactToday({ ...base, agencySuspicionScore: 85 })).toBe(false);
    expect(isEligibleToContactToday({ ...base, agencySuspicionScore: 84 })).toBe(true);
  });
  it("incomplet sau deja contactat: neeligibil", () => {
    expect(isEligibleToContactToday({ ...base, size: null })).toBe(false);
    expect(isEligibleToContactToday({ ...base, step1SentAt: "2026-12-21T10:15:00+02:00" })).toBe(false);
  });
});

describe("contorul zilnic", () => {
  it("numără doar pasul 1 trimis azi, o dată per proprietar", () => {
    const rows = [
      queue({ sent_at: "2026-12-22T09:30:00+02:00" }),
      queue({ sent_at: "2026-12-22T10:15:00+02:00" }),
      queue({ prospect_listing_id: "p2", sent_at: "2026-12-22T10:15:00+02:00" }),
      queue({ prospect_listing_id: "p3", sent_at: "2026-12-21T10:15:00+02:00" }),
      queue({ prospect_listing_id: "p4", template_name: "alt_sablon", sent_at: "2026-12-22T10:15:00+02:00" }),
    ];
    expect(countStep1SentToday(rows, new Date(NOW))).toBe(2);
  });
});

describe("voce doar după răspuns interesat", () => {
  it("fără răspuns: fără apel", () => {
    expect(canVoiceCallAfterInterestedReply(deriveTwoStepState([], [], { now: NOW }), "new")).toBe(false);
  });
  it("acord sau întrebare: apel permis", () => {
    const agreed = deriveTwoStepState([queue({})], [msg({ content: "DA, publicați", button_title: "DA, publicați" })], { now: NOW });
    expect(canVoiceCallAfterInterestedReply(agreed, "new")).toBe(true);
    const question = deriveTwoStepState([queue({})], [msg({ content: "Am o întrebare", button_title: "Am o întrebare" })], { now: NOW });
    expect(canVoiceCallAfterInterestedReply(question, "new")).toBe(true);
  });
  it("refuz: fără apel, chiar dacă starea spune interested", () => {
    const refused = deriveTwoStepState([queue({})], [msg({ content: "Nu doresc", button_title: "Nu doresc" })], { now: NOW });
    expect(canVoiceCallAfterInterestedReply(refused, "interested")).toBe(false);
  });
});
