import { describe, expect, it } from "vitest";
import {
  interestedReplyKind, selectTop5CallNow,
} from "../../supabase/functions/_shared/top5CallNow";

const prospect = (id: string, phone: string, extra: Record<string, unknown> = {}) => ({
  id,
  phone_normalized: phone,
  seller_type: "privat",
  lead_score: 80,
  agency_suspicion_score: 10,
  do_not_call: false,
  is_active: true,
  retry_count: 0,
  ...extra,
});
const reply = (phone: string, content: string, at = "2026-12-18T10:00:00Z") => ({
  phone_normalized: phone, content, created_at: at,
});

describe("top5CallNow", () => {
  it("doar răspuns interesat pe WhatsApp intră în listă", () => {
    expect(interestedReplyKind("DA, publicați gratuit")).toBe("acord");
    expect(interestedReplyKind("Am o întrebare")).toBe("intrebare");
    expect(interestedReplyKind("Bună ziua, cât durează publicarea?")).toBe("scris");
    expect(interestedReplyKind("Nu doresc")).toBeNull();
    expect(interestedReplyKind("Nu sunt interesat")).toBeNull();
    expect(interestedReplyKind("")).toBeNull();
  });

  it("fără răspuns pe WhatsApp nu e sunare la rece", () => {
    const out = selectTop5CallNow([prospect("1", "+40724111111")], []);
    expect(out).toEqual([]);
  });

  it("pragurile aprobate: privat, scor peste 60, agenție sub 85, fără do_not_call", () => {
    const phones = ["+40724111111", "+40724222222", "+40724333333", "+40724444444", "+40724555555"];
    const prospects = [
      prospect("ok", phones[0]),
      prospect("scor60", phones[1], { lead_score: 60 }),
      prospect("agentie85", phones[2], { agency_suspicion_score: 85 }),
      prospect("dnc", phones[3], { do_not_call: true }),
      prospect("neconfirmat", phones[4], { seller_type: "de_verificat" }),
    ];
    const replies = phones.map((p) => reply(p, "Am o întrebare"));
    expect(selectTop5CallNow(prospects, replies).map((c) => c.prospect.id)).toEqual(["ok"]);
  });

  it("refuzul cel mai recent scoate proprietarul, interesul recent îl readuce", () => {
    const p = [prospect("1", "+40724111111")];
    const refused = selectTop5CallNow(p, [
      reply("0724111111", "Am o întrebare", "2026-12-18T09:00:00Z"),
      reply("0724111111", "Nu doresc", "2026-12-18T10:00:00Z"),
    ]);
    expect(refused).toEqual([]);
    const back = selectTop5CallNow(p, [
      reply("0724111111", "Nu doresc", "2026-12-18T09:00:00Z"),
      reply("0724111111", "DA, publicați gratuit", "2026-12-18T10:00:00Z"),
    ]);
    expect(back.map((c) => c.replyKind)).toEqual(["acord"]);
  });

  it("ordonare acord, întrebare, scris; un singur anunț per proprietar; maximum 5", () => {
    const prospects = [
      prospect("scris", "+40724111111"),
      prospect("intrebare", "+40724222222"),
      prospect("acord", "+40724333333"),
      prospect("acord-dublu", "0724333333"),
    ];
    const replies = [
      reply("+40724111111", "Mulțumesc, vorbim mâine"),
      reply("+40724222222", "Am o întrebare"),
      reply("+40724333333", "DA, publicați gratuit"),
    ];
    const out = selectTop5CallNow(prospects, replies);
    expect(out.map((c) => c.prospect.id)).toEqual(["acord", "intrebare", "scris"]);
    expect(out[0].replyLabel).toContain("A răspuns pe WhatsApp");
  });

  it("filtrul 3+ încercări rămâne opțional", () => {
    const p = [prospect("1", "+40724111111", { retry_count: 3 })];
    const r = [reply("+40724111111", "Am o întrebare")];
    expect(selectTop5CallNow(p, r)).toHaveLength(1);
    expect(selectTop5CallNow(p, r, { skipPreviouslyCalled: true })).toEqual([]);
  });
});
