import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));
import { deadlineCounts, type TodayBookingRequest } from "./adminTodayWork";
import type { OwnerReplyConversation } from "./ownerReplies";

/**
 * Insignele din meniu pentru termene (Adrian, 2026-12-25): răspunsurile care
 * expiră și cererile neconfirmate se văd fără deschiderea paginii Astăzi,
 * iar numărul e egal cu lista pentru că insigna, contorul din Astăzi și
 * lista deschisă folosesc aceeași definiție (`deadlineCounts`).
 */
describe("insigne meniu — număr egal cu lista", () => {
  const now = Date.parse("2026-12-25T08:00:00Z");
  const conv = (patch: Partial<OwnerReplyConversation>): OwnerReplyConversation => ({
    id: "c", phone_normalized: "+40722123456", wa_profile_name: null, status: null,
    last_inbound_at: "2026-12-25T07:00:00Z", last_outbound_at: null, window_expires_at: null,
    ...patch,
  });
  const req = (patch: Partial<TodayBookingRequest>): TodayBookingRequest => ({
    check_in: "2026-12-27", status: "pending", owner_confirmed_at: null,
    payment_status: null, paid_at: null, refunded_at: null,
    payment_amount_cents: null, payment_currency: null, refund_amount_cents: null,
    ...patch,
  });

  it("numără doar ferestrele WhatsApp încă deschise", () => {
    const counts = deadlineCounts(
      [
        conv({ id: "deschisa" }),
        conv({ id: "expirata", last_inbound_at: "2026-12-23T07:00:00Z" }),
        conv({ id: "inchisa", status: "closed" }),
      ],
      [],
      "2026-12-25",
      now,
    );
    expect(counts.repliesExpiring).toBe(1);
  });

  it("numără doar cererile viitoare neplătite fără confirmare", () => {
    const counts = deadlineCounts(
      [],
      [
        req({}),
        req({ check_in: "2026-12-20" }),
        req({ owner_confirmed_at: "2026-12-25T07:00:00Z" }),
        req({ status: "cancelled" }),
        req({ payment_status: "paid", paid_at: "2026-12-25T07:00:00Z" }),
      ],
      "2026-12-25",
      now,
    );
    expect(counts.bookingRequestsUnconfirmed).toBe(1);
  });

  it("insignele stau pe intrările care deschid listele numărate", () => {
    const nav = readFileSync("src/components/admin/adminNavConfig.tsx", "utf8");
    expect(nav).toContain('badgeKeys: ["repliesExpiring", "hotProspects"]');
    expect(nav).toContain('value: "hub-bookings"');
    expect(nav).toContain('badgeKey: "bookingRequestsUnconfirmed"');
  });

  it("meniul și Astăzi citesc aceeași definiție, nu copii separate", () => {
    const work = readFileSync("src/lib/adminTodayWork.ts", "utf8");
    // O singură definiție, folosită de fetch-ul din Astăzi și de cel din meniu.
    expect(work.match(/deadlineCounts\(conversations, bookingRequests/g)).toHaveLength(2);
    expect(work).toContain("openOwnerReplies(conversations, now)");
    expect(work).toContain("isUnconfirmedBookingRequest(r, today, now)");

    const admin = readFileSync("src/pages/Admin.tsx", "utf8");
    expect(admin).toContain("fetchDeadlineCounts");
    expect(admin).toContain("repliesExpiring: deadlineCounts?.repliesExpiring ?? 0");
    expect(admin).toContain("bookingRequestsUnconfirmed: deadlineCounts?.bookingRequestsUnconfirmed ?? 0");

    const sidebar = readFileSync("src/components/admin/AppAdminSidebar.tsx", "utf8");
    expect(sidebar).toContain("răspunsuri care expiră");
    expect(sidebar).toContain("cereri rezervare neconfirmate");
    expect(sidebar).toContain("tab.badgeKeys");
  });
});
