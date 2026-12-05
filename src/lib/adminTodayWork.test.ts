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