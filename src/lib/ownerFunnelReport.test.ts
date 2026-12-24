import { describe, expect, it } from "vitest";
import {
  computeOwnerFunnel, funnelReasonLabel, ownerFunnelReportText, sweepNoteDate,
} from "../../supabase/functions/_shared/ownerFunnelReport";

// Gardă raport zilnic cu pâlnia (24 dec 2026): colectate/stoc/eligibili și
// motivele salvate de respingere/eșec, vizibile a doua zi dimineață.
const Y = "2026-12-23T22:00:00.000Z"; // 24 dec 00:00 București
const D = "2026-12-24T22:00:00.000Z";
const complete = {
  seller_type: "privat", lead_score: 80, price: 600, size: 47, rooms: 2,
  phone_normalized: "+40724000001", outreach_status: null,
  created_at: "2026-12-20T08:00:00.000Z",
};

describe("ownerFunnelReport", () => {
  it("motivele salvate se etichetează în română, fără numere de telefon", () => {
    expect(funnelReasonLabel("undeliverable_131026: Message undeliverable")).toContain("131026");
    expect(funnelReasonLabel("stale_over_30_days")).toContain("vechime");
    expect(funnelReasonLabel("baleiere:incomplete@2026-12-24T10:00:00.000Z")).toBe("baleiere: anunț incomplet");
    expect(funnelReasonLabel("deduplicat: prim contact deja trimis")).toContain("duplicat");
    expect(funnelReasonLabel("eroare la +40724000001 necunoscută")).not.toContain("724000001");
    expect(funnelReasonLabel(null)).toBe("fără motiv salvat");
    expect(sweepNoteDate("baleiere:no_phone@2026-12-24T10:00:00.000Z")).toBe(Date.parse("2026-12-24T10:00:00.000Z"));
    expect(sweepNoteDate("agentie")).toBeNull();
  });

  it("pâlnia numără colectate, stoc, eligibili și motivele de ieri", () => {
    const s = computeOwnerFunnel({
      yesterdayStartIso: Y, dayStartIso: D, now: new Date("2026-12-24T06:00:00.000Z"),
      collectedYesterday: [
        { seller_type: "privat" }, { seller_type: "agentie" }, { seller_type: "de_verificat" },
      ],
      activeNow: [
        complete,
        { ...complete, outreach_status: "whatsapp_sent" },
        { ...complete, lead_score: 40, outreach_error: "baleiere:low_score@2026-12-24T10:00:00.000Z" },
        { seller_type: "agentie" },
      ],
      queueYesterday: [
        { status: "sent", sent_at: "2026-12-24T07:00:00.000Z", updated_at: "2026-12-24T07:00:00.000Z" },
        { status: "failed", last_error: "undeliverable_131026", updated_at: "2026-12-24T13:15:00.000Z" },
        { status: "cancelled", last_error: "stale_over_30_days", updated_at: "2026-12-24T07:00:00.000Z" },
        // Din altă zi: nu intră în motivele de ieri.
        { status: "failed", last_error: "undeliverable_131026", updated_at: "2026-12-22T13:15:00.000Z" },
      ],
    });
    expect(s.collectedYesterday).toEqual({ total: 3, privat: 1, agentie: 1, deVerificat: 1 });
    expect(s.activeNow.total).toBe(4);
    expect(s.completePrivateNow).toBe(3);
    expect(s.eligibleUncontactedNow).toBe(1);
    expect(s.sentYesterday).toBe(1);
    expect(s.failedYesterday).toBe(1);
    expect(s.cancelledYesterday).toBe(1);
    expect(s.reasonsYesterday.map((r) => r.label)).toEqual(expect.arrayContaining([
      expect.stringContaining("131026"),
      expect.stringContaining("vechime"),
      "baleiere: scor ≤ 60",
    ]));
    const text = ownerFunnelReportText(s);
    expect(text).toContain("Pâlnia proprietari:");
    expect(text).toContain("Motive salvate ieri");
    expect(text).not.toContain("724000001");
  });

  it("zi fără motive salvate se spune explicit, nu se ascunde", () => {
    const s = computeOwnerFunnel({ yesterdayStartIso: Y, dayStartIso: D });
    expect(ownerFunnelReportText(s)).toContain("niciunul");
  });
});
