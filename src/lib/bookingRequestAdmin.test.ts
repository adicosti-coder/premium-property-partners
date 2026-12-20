import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  bookingPaymentBadge,
  bookingPaymentSummary,
  formatBookingPaymentAmount,
  isBookingPaid,
  isPaidUnconfirmed,
  manualBookingStatusGuard,
  showBookingEngineLink,
  sortBookingRequests,
  type BookingPaymentRow,
} from "@/lib/bookingRequestAdmin";

const row = (patch: Partial<BookingPaymentRow>): BookingPaymentRow => ({
  status: "pending",
  payment_status: null,
  paid_at: null,
  refunded_at: null,
  payment_amount_cents: null,
  payment_currency: null,
  refund_amount_cents: null,
  ...patch,
});

const paidLive = row({
  status: "confirmed",
  payment_status: "paid",
  paid_at: "2026-12-19T13:33:33Z",
  payment_amount_cents: 11025,
  payment_currency: "eur",
});
const paidSandbox = row({
  status: "pending",
  payment_status: "paid",
  paid_at: "2026-12-19T13:33:33Z",
  payment_amount_cents: 11025,
  payment_currency: "eur",
});

describe("Admin rezervări directe: plata e vizibilă și păzită (2026-12-19)", () => {
  it("distinge plătit live, plătit neconfirmat, checkout neplătit, rambursat, eșuat", () => {
    expect(isBookingPaid(paidLive)).toBe(true);
    expect(isPaidUnconfirmed(paidLive)).toBe(false);
    expect(isPaidUnconfirmed(paidSandbox)).toBe(true);
    expect(bookingPaymentBadge(paidLive).label).toBe("Plătită cu cardul");
    expect(bookingPaymentBadge(paidSandbox).label).toContain("neconfirmată");
    expect(bookingPaymentBadge(row({ payment_status: "checkout_created" })).label).toContain("neplătită");
    expect(bookingPaymentBadge(row({ payment_status: "refunded" })).tone).toBe("refunded");
    expect(bookingPaymentBadge(row({ payment_status: "failed" })).tone).toBe("failed");
    expect(bookingPaymentBadge(row({})).label).toBe("Fără plată online");
    // paid fără paid_at nu e dovadă de plată.
    expect(isBookingPaid(row({ payment_status: "paid" }))).toBe(false);
  });

  it("suma plătită e în format românesc cu virgulă", () => {
    expect(formatBookingPaymentAmount(paidLive)).toContain("110,25");
    expect(formatBookingPaymentAmount(row({}))).toBeNull();
  });

  it("linkul Pynbooking dispare peste o plată și pe cereri închise", () => {
    expect(showBookingEngineLink(paidLive)).toBe(false);
    expect(showBookingEngineLink(paidSandbox)).toBe(false);
    expect(showBookingEngineLink(row({ status: "cancelled" }))).toBe(false);
    expect(showBookingEngineLink(row({ status: "declined" }))).toBe(false);
    expect(showBookingEngineLink(row({}))).toBe(true);
    expect(showBookingEngineLink(row({ payment_status: "checkout_created" }))).toBe(true);
  });

  it("anularea manuală peste o plată cere confirmare destructivă cu consecința", () => {
    const guard = manualBookingStatusGuard(paidLive, "cancelled");
    expect(guard.needsConfirmation).toBe(true);
    expect(guard.destructive).toBe(true);
    expect(guard.description).toContain("nu rambursează");
    expect(manualBookingStatusGuard(paidLive, "contacted").needsConfirmation).toBe(true);
    expect(manualBookingStatusGuard(row({}), "cancelled").needsConfirmation).toBe(false);
  });

  it("ordinea pune plătitele neconfirmate primele, rezumatul numără banii", () => {
    const sorted = sortBookingRequests([row({}), paidLive, paidSandbox, row({ status: "cancelled" })]);
    expect(sorted[0]).toBe(paidSandbox);
    expect(sorted[1]).toBe(paidLive);
    expect(bookingPaymentSummary([paidLive, paidSandbox, row({})])).toEqual({
      paidCount: 2,
      paidUnconfirmedCount: 1,
      unpaidPendingCount: 1,
      awaitingConfirmationCount: 1,
    });
  });

  it("panoul citește câmpurile de plată și folosește politica + confirmarea", () => {
    const panel = readFileSync("src/components/admin/BookingRequestsPanel.tsx", "utf8");
    for (const field of ["payment_status", "paid_at", "payment_amount_cents", "refunded_at", "owner_confirmed_at", "confirmed_total"]) {
      expect(panel, field).toContain(field);
    }
    expect(panel).toContain("bookingRequestAdmin");
    expect(panel).toContain("ConfirmActionDialog");
    expect(panel).toContain("showBookingEngineLink");
    expect(panel).toContain("manualBookingStatusGuard");
  });
});
