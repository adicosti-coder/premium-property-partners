// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  blockReasonLabel,
  computeOwnerReplyCorrectness,
  ownerReplyCorrectnessText,
  ownerReplyCorrectnessUnavailableText,
} from "../../supabase/functions/_shared/ownerReplyCorrectness";

// Gardă raport zilnic de corectitudine (Adrian, 25 dec 2026): răspunsurile
// proprietarilor de ieri, corect vs greșit din jurnalul de decizii / starea
// fluxului / mesaje, blocările gărdei grupate pe motiv, ferestrele expirate
// fără pasul 2 pe zonă·tip, ziua goală explicită și eșecul citirii care nu
// blochează raportul de la 08:00. Fără numere de telefon în e-mail.
const Y = "2026-12-23T22:00:00.000Z"; // 24 dec 00:00 București
const D = "2026-12-24T22:00:00.000Z"; // 25 dec 00:00 București
const NOW = new Date("2026-12-25T06:00:00.000Z"); // 25 dec 08:00 București

const STEP2_TEXT =
  "Bună ziua! Îl preluăm gratuit, cu experiență de peste 25 de ani. " +
  "Vedeți anunțul pe realtrust.ro. Retragerea se face oricând printr-un mesaj aici.";
const BUTTONS = [
  { id: "btn_publish_yes", title: "DA, publicați" },
  { id: "btn_has_question", title: "Am o întrebare" },
  { id: "btn_opt_out", title: "Nu doresc" },
];
const conv = (id: string, phone: string) => ({ id, phone_normalized: phone });
const reply = (id: string, content: string, at: string) => ({
  conversation_id: id, content, created_at: at,
});
const step2Decision = (id: string, at: string, over = {}) => ({
  conversation_id: id, decision: "sent", auto_kind: "owner_two_step2",
  message_text: STEP2_TEXT, buttons_sent: BUTTONS, created_at: at, ...over,
});
const base = {
  yesterdayStartIso: Y, dayStartIso: D, now: NOW,
  conversations: [
    conv("c1", "+40724000001"), conv("c2", "+40724000002"),
    conv("c3", "+40724000003"), conv("c4", "+40724000004"),
    conv("c5", "+40724000005"), conv("c6", "+40724000006"),
  ],
  step1Phones: [
    "+40724000001", "+40724000002", "+40724000003",
    "+40724000004", "+40724000005", "+40724000006",
  ],
};

describe("ownerReplyCorrectness", () => {
  it("corect = pasul 2 aprobat complet în fereastră; fără butoane nu e corect", () => {
    const s = computeOwnerReplyCorrectness({
      ...base,
      replies: [
        reply("c1", "Da, mai este valabil", "2026-12-24T07:00:00.000Z"),
        reply("c2", "Da, este disponibil", "2026-12-24T07:00:00.000Z"),
      ],
      decisions: [
        step2Decision("c1", "2026-12-24T07:05:00.000Z"),
        // Varianta greșită: pas 2 fără butoane, blocată de gardă.
        step2Decision("c2", "2026-12-24T07:05:00.000Z", {
          decision: "blocked", buttons_sent: [],
          reason_code: "two_step_step2_incomplete",
          reason_ro: "Pasul 2 a fost blocat: lipseau butoanele aprobate sau textul aprobat.",
        }),
      ],
    });
    // c2 e încă în fereastră la 08:00 (răspuns ieri 09:00 București):
    // nici corect, nici greșit încă, dar blocarea e vizibilă.
    expect(s.repliesYesterday).toBe(2);
    expect(s.correct).toBe(1);
    expect(s.correctStep2).toBe(1);
    expect(s.wrong).toBe(0);
    expect(s.pendingInWindow).toBe(1);
    expect(s.pendingAfterBlock).toBe(1);
    expect(s.blocksYesterday).toEqual([{
      label: "Pasul 2 a fost blocat: lipseau butoanele aprobate sau textul aprobat.",
      count: 1,
    }]);
  });

  it("greșit = blocat fără pasul 2 corect și fereastră expirată fără pasul 2", () => {
    const s = computeOwnerReplyCorrectness({
      ...base,
      replies: [
        // Ieri 00:30 București: fereastra a expirat înainte de raport.
        reply("c1", "Da, mai este valabil", "2026-12-23T22:30:00.000Z"),
        reply("c2", "Da, este disponibil", "2026-12-23T22:30:00.000Z"),
      ],
      decisions: [{
        conversation_id: "c1", decision: "blocked",
        reason_code: "two_step_step2_only:owner_collab_yes",
        reason_ro: "Mesaj automat blocat înainte de pasul 2 (variantă neaprobată: owner_collab_yes); singurul mesaj de continuare permis este pasul 2 aprobat cu butoane.",
        created_at: "2026-12-23T22:35:00.000Z",
      }],
    });
    expect(s.correct).toBe(0);
    expect(s.wrong).toBe(2);
    expect(s.wrongBlockedWithoutStep2).toBe(1);
    expect(s.wrongWindowExpired).toBe(1);
    // Ferestrele lor expiră azi 00:30 București, nu ieri: nu intră în
    // lista „expirate ieri” (aceea e pentru răspunsurile de alaltăieri).
    expect(s.expiredYesterday).toBe(0);
  });

  it("refuz corect = închidere exactă + do-not-contact; fără DNC e greșit", () => {
    const s = computeOwnerReplyCorrectness({
      ...base,
      replies: [
        reply("c1", "Nu doresc", "2026-12-24T08:00:00.000Z"),
        reply("c2", "Nu sunt interesat, mulțumesc", "2026-12-24T08:00:00.000Z"),
      ],
      decisions: [{
        conversation_id: "c1", decision: "sent",
        auto_kind: "owner_two_step_optout",
        message_text:
          "Am înțeles, vă mulțumesc pentru răspuns! Nu vă mai contactăm în legătură cu acest anunț. O zi frumoasă!",
        buttons_sent: [], created_at: "2026-12-24T08:01:00.000Z",
      }],
      dncPhones: ["+40724000001"],
    });
    expect(s.correctRefusal).toBe(1);
    expect(s.wrongRefusal).toBe(1);
    expect(s.correct).toBe(1);
    expect(s.wrong).toBe(1);
  });

  it("pasul 2 doar în mesaje, fără jurnal, e nemăsurabil, nu inventat corect", () => {
    const s = computeOwnerReplyCorrectness({
      ...base,
      replies: [reply("c1", "Da, mai este valabil", "2026-12-24T07:00:00.000Z")],
      outbound: [{
        conversation_id: "c1", content: STEP2_TEXT,
        tool_call: { auto_reply: "owner_two_step2" },
        created_at: "2026-12-24T07:05:00.000Z",
      }],
    });
    expect(s.correct).toBe(0);
    expect(s.wrong).toBe(0);
    expect(s.unmeasurable).toBe(1);
    expect(ownerReplyCorrectnessText(s)).toContain("Nemăsurabil încă: 1");
  });

  it("blocările se grupează pe motiv, fără numere de telefon", () => {
    const label = blockReasonLabel({
      reason_ro: "Mesaj blocat pentru +40724000001 din cauza refuzului.",
    });
    expect(label).not.toContain("724000001");
    const s = computeOwnerReplyCorrectness({
      ...base,
      replies: [],
      decisions: [
        { decision: "blocked", reason_ro: "Motiv A", created_at: "2026-12-24T07:00:00.000Z" },
        { decision: "blocked", reason_ro: "Motiv A", created_at: "2026-12-24T08:00:00.000Z" },
        { decision: "blocked", reason_ro: "Motiv B", created_at: "2026-12-24T09:00:00.000Z" },
        // Din altă zi: nu intră în blocările de ieri.
        { decision: "blocked", reason_ro: "Motiv A", created_at: "2026-12-22T09:00:00.000Z" },
        { decision: "sent", reason_ro: "Motiv A", created_at: "2026-12-24T09:00:00.000Z" },
      ],
    });
    expect(s.blocksYesterday).toEqual([
      { label: "Motiv A", count: 2 },
      { label: "Motiv B", count: 1 },
    ]);
  });

  it("ferestrele expirate ieri se listează pe zonă · tip, fără date personale", () => {
    const s = computeOwnerReplyCorrectness({
      ...base,
      // Răspuns alaltăieri 10:00 București: fereastra expiră ieri 10:00.
      replies: [
        reply("c1", "Da, mai este valabil", "2026-12-23T08:00:00.000Z"),
        reply("c2", "Da, este disponibil", "2026-12-23T08:00:00.000Z"),
        reply("c3", "Da, mai este valabil", "2026-12-23T08:00:00.000Z"),
      ],
      decisions: [step2Decision("c3", "2026-12-23T09:00:00.000Z")],
      flowStates: [
        {
          phone_normalized: "+40724000001", state: "confirmat",
          owner_corrected_zone: "zona spitalului județean",
          listing_zone: "Centru", prospect_listing_id: "l1",
        },
        {
          phone_normalized: "+40724000002", state: "confirmat",
          listing_zone: "Iosefin", prospect_listing_id: "l2",
        },
      ],
      listings: [
        { id: "l1", zone: "Centru", category: "vanzare" },
        { id: "l2", zone: "Iosefin", category: "inchiriere" },
      ],
    });
    // c3 a primit pasul 2 în fereastră: nu e expirat fără pasul 2.
    expect(s.expiredYesterday).toBe(2);
    expect(s.expiredByZoneType).toEqual(expect.arrayContaining([
      { label: "zona spitalului județean · vânzare", count: 1 },
      { label: "Iosefin · închiriere", count: 1 },
    ]));
    const text = ownerReplyCorrectnessText(s);
    expect(text).not.toContain("724000001");
    expect(text).toContain("expirate ieri fără pasul 2 trimis: 2");
  });

  it("ziua goală se spune explicit, secțiunea nu lipsește", () => {
    const s = computeOwnerReplyCorrectness({ ...base, replies: [] });
    const text = ownerReplyCorrectnessText(s);
    expect(text).toContain("Corectitudine răspunsuri proprietari (ieri):");
    expect(text).toContain("Niciun răspuns de proprietar ieri");
    expect(text).toContain("nicio blocare");
    expect(text).toContain("expirate ieri fără pasul 2 trimis: niciuna");
  });

  it("răspunsul fără dovadă de pasul 1 e în afara măsurării, spus explicit", () => {
    const s = computeOwnerReplyCorrectness({
      ...base,
      step1Phones: [],
      replies: [reply("c1", "Da, mai este valabil", "2026-12-24T07:00:00.000Z")],
    });
    expect(s.repliesYesterday).toBe(0);
    expect(s.excludedNoStep1Evidence).toBe(1);
    expect(ownerReplyCorrectnessText(s)).toContain("În afara măsurării: 1");
  });

  it("eșecul citirii nu blochează raportul zilnic", () => {
    expect(ownerReplyCorrectnessUnavailableText())
      .toContain("raportul zilnic continuă fără ea");
    const digest = readFileSync(
      new URL(
        "../../supabase/functions/moderation-digest/index.ts",
        import.meta.url,
      ),
      "utf8",
    );
    expect(digest).toContain("gatherOwnerReplyCorrectness");
    expect(digest).toContain("ownerReplyCorrectnessUnavailableText()");
    expect(digest).toContain('console.error("owner_reply_correctness"');
  });
});
