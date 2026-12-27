import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));
import { isOpenProspect, summarizeTodayWork, type WorkProspect } from "./adminTodayWork";
import { classifyQueueItem, filterQueue } from "../../supabase/functions/_shared/waHubRules";
const p: WorkProspect = { id: "p", is_active: true, lifecycle_status: "new", seller_type: "privat", lead_score: 85, phone_normalized: "+40722123456" };
const linked = (prospect = p, id = "m") => ({ id, prospect_listing_id: prospect.id, prospect });
const empty = { approvals: [], hot: [], prepared: [], queue: [], anomalies: 0 };
describe("Astăzi — cazuri care mai cer acțiune", () => {
  it("păstrează eșecul arhivat în istoric, nu în lista WhatsApp de rezolvat", () => {
    const archived = { actionable: false, status: "failed", last_error: "http_500", scheduled_at: null };
    expect(classifyQueueItem(archived)).toBe("benign");
    expect(filterQueue([archived], "action")).toHaveLength(0);
    expect(filterQueue([archived], "all")).toHaveLength(1);
  });
  it("nu numără agențiile în aprobări, mesaje sau eșecuri", () => {
    const agency = { ...p, seller_type: "agentie" };
    const result = summarizeTodayWork({ ...empty, approvals: [linked(agency)], prepared: [linked(agency)], queue: [{ ...linked(agency), status: "failed", last_error: "http_500", scheduled_at: null }] });
    expect(result.urgentTotal).toBe(0);
    expect(result.waFailed).toBe(0);
  });
  it("nu numără anunțurile expirate chiar dacă is_active a rămas true", () => {
    expect(isOpenProspect({ ...p, lifecycle_status: "expired" })).toBe(false);
  });
  it("nu numără anunțurile retrase manual chiar dacă starea a rămas new", () => {
    expect(isOpenProspect({ ...p, dismissed_at: "2026-12-05" })).toBe(false);
  });
  it("nu numără anunțurile inactive", () => {
    expect(isOpenProspect({ ...p, is_active: false })).toBe(false);
  });
  it("separă lipsa WhatsApp de eșecurile care se pot relua", () => {
    const result = summarizeTodayWork({ ...empty, queue: [{ ...linked(), status: "failed", last_error: "undeliverable_131026", scheduled_at: null }] });
    expect(result.waFailed).toBe(0);
    expect(result.noWhatsApp).toBe(1);
    expect(result.urgentTotal).toBe(1);
  });
  it("totalul numără o singură dată același anunț și păstrează anomaliile", () => {
    const result = summarizeTodayWork({ ...empty, approvals: [linked()], hot: [p], prepared: [linked()], queue: [{ ...linked(), status: "failed", last_error: "http_500", scheduled_at: null }], anomalies: 3 });
    expect(result.urgentTotal).toBe(4);
  });
  it("nu ascunde eșecurile clienților fără anunț asociat", () => {
    const result = summarizeTodayWork({ ...empty, queue: [{ id: "client", prospect_listing_id: null, prospect: null, status: "failed", last_error: "http_500", scheduled_at: null }] });
    expect(result.waFailed).toBe(1);
  });
  it("nu trimite la apel numerele fixe sau proprietarii cu interdicție de contact", () => {
    const queue = [{ ...linked({ ...p, phone_normalized: "+40256123456" }), status: "failed", last_error: "131026", scheduled_at: null }, { ...linked({ ...p, do_not_call: true }, "stop"), status: "failed", last_error: "131026", scheduled_at: null }];
    expect(summarizeTodayWork({ ...empty, queue }).noWhatsApp).toBe(0);
  });
});
import { isArrivalToday, isStaleLead, isUnconfirmedBookingRequest } from "./adminTodayWork";
import { TODAY_ROUTES } from "./adminTodayRoutes";

describe("Astăzi — contoarele cu termen", () => {
  const now = Date.parse("2026-12-24T19:00:00Z");
  it("lead vechi: nou, necontactat, peste 24h; nu contactat/închis/arhivat", () => {
    const base = { created_at: "2026-12-23T18:00:00Z", engagement_status: null };
    expect(isStaleLead(base, now)).toBe(true);
    expect(isStaleLead({ ...base, created_at: "2026-12-24T18:00:00Z" }, now)).toBe(false);
    expect(isStaleLead({ ...base, engagement_status: "contacted" }, now)).toBe(false);
    expect(isStaleLead({ ...base, touch_count: 1 }, now)).toBe(false);
    expect(isStaleLead({ ...base, crm_status: "vandut" }, now)).toBe(false);
    expect(isStaleLead({ ...base, archived_at: "2026-12-24" }, now)).toBe(false);
  });
  it("cerere neconfirmată: viitoare, neplătită, fără confirmare; nu trecută/plătită/anulată", () => {
    const base = { check_in: "2026-12-26", status: "pending", owner_confirmed_at: null, payment_status: null, paid_at: null, refunded_at: null, payment_amount_cents: null, payment_currency: null, refund_amount_cents: null };
    expect(isUnconfirmedBookingRequest(base, "2026-12-24")).toBe(true);
    expect(isUnconfirmedBookingRequest({ ...base, check_in: "2026-12-20" }, "2026-12-24")).toBe(false);
    expect(isUnconfirmedBookingRequest({ ...base, status: "cancelled" }, "2026-12-24")).toBe(false);
    expect(isUnconfirmedBookingRequest({ ...base, payment_status: "paid", paid_at: "2026-12-24" }, "2026-12-24")).toBe(false);
    expect(isUnconfirmedBookingRequest({ ...base, owner_confirmed_at: new Date().toISOString() }, "2026-12-24")).toBe(false);
  });
  it("sosire azi: check-in azi, neanulată", () => {
    expect(isArrivalToday({ check_in: "2026-12-24", status: "confirmed" }, "2026-12-24")).toBe(true);
    expect(isArrivalToday({ check_in: "2026-12-24", status: "cancelled" }, "2026-12-24")).toBe(false);
    expect(isArrivalToday({ check_in: "2026-12-25", status: "confirmed" }, "2026-12-24")).toBe(false);
  });
  it("fiecare contor deschide lista exactă filtrată", () => {
    expect(TODAY_ROUTES.replies).toContain("step=replies");
    expect(TODAY_ROUTES.bookingRequestsUnconfirmed).toContain("filter=unconfirmed");
    expect(TODAY_ROUTES.staleLeads).toContain("filter=stale-24h");
    expect(TODAY_ROUTES.arrivalsToday).toContain("filter=arrivals-today");
  });
});
import { urgentBreakdownWithDeadlines } from "./adminTodayWork";

describe("Astăzi — detalierea insignei de rezolvat", () => {
  it("suma detaliilor afișate este exact insigna, cu același anunț o singură dată", () => {
    const other = { ...p, id: "q" };
    const result = summarizeTodayWork({
      ...empty,
      approvals: [linked(), linked(other, "m2")],
      hot: [p, other],
      prepared: [linked()],
      queue: [
        { ...linked(), status: "failed", last_error: "undeliverable_131026", scheduled_at: null },
        { ...linked(other, "m3"), status: "failed", last_error: "http_500", scheduled_at: null },
      ],
      anomalies: 2,
    });
    // p și q sunt deja la „de verificat”: fierbinți, mesaje, de sunat și
    // WhatsApp eșuate nu mai contribuie cazuri distincte noi.
    expect(result.urgentBreakdown).toEqual([
      { key: "verify", label: "de verificat", count: 2 },
      { key: "anomalies", label: "probleme automatizări", count: 2 },
    ]);
    expect(result.urgentBreakdown.reduce((s, i) => s + i.count, 0)).toBe(result.urgentTotal);
  });
  it("categoriile fără suprapunere apar toate, în ordinea de citire", () => {
    const result = summarizeTodayWork({
      ...empty,
      approvals: [linked({ ...p, id: "a" })],
      hot: [{ id: "b" }],
      queue: [{ ...linked({ ...p, id: "c" }), status: "failed", last_error: "undeliverable_131026", scheduled_at: null }],
    });
    expect(result.urgentBreakdown.map(i => `${i.count} ${i.label}`)).toEqual([
      "1 de verificat", "1 de sunat", "1 fierbinte",
    ]);
    expect(result.urgentTotal).toBe(3);
  });
  it("categoriile cu termen se adaugă înainte și suma rămâne insigna", () => {
    const summary = summarizeTodayWork({ ...empty, approvals: [linked()] });
    const breakdown = urgentBreakdownWithDeadlines(summary.urgentBreakdown, {
      repliesExpiring: 2, bookingRequestsUnconfirmed: 1, staleLeads: 0, arrivalsToday: 3,
    });
    expect(breakdown.map(i => `${i.count} ${i.label}`)).toEqual([
      "2 răspunsuri care expiră", "1 cerere neconfirmată", "3 sosiri azi", "1 de verificat",
    ]);
    expect(breakdown.reduce((s, i) => s + i.count, 0)).toBe(summary.urgentTotal + 2 + 1 + 0 + 3);
  });
});
