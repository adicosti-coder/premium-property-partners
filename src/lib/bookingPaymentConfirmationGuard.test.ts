import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canOpenCardPayment,
  confirmedAmountCents,
  validateConfirmedTotal,
} from "./bookingPaymentConfirmation";

/**
 * Gardă confirmarea lui Adrian înainte de plata cu cardul (20 Dec 2026):
 * cererea ajunge întâi la Adrian, plata se deschide doar după confirmarea
 * lui, cu tariful confirmat — fără suprapuneri și fără tarif greșit.
 */
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const checkout = read("supabase/functions/create-booking-checkout/index.ts");
const confirmFn = read("supabase/functions/confirm-booking-for-payment/index.ts");
const rezervare = read("src/pages/Rezervare.tsx");
const bookingForm = read("src/components/BookingForm.tsx");
const panel = read("src/components/admin/BookingRequestsPanel.tsx");
const migration = read(
  "supabase/migrations/20261220210000_confirmare-inainte-plata-card.sql",
);

const row = (over: Record<string, unknown> = {}) => ({
  status: "contacted",
  owner_confirmed_at: "2026-12-20T18:00:00Z",
  confirmed_total: 110.25,
  paid_at: null,
  ...over,
});

describe("Adrian confirms before card payment", () => {
  it("payment opens only after his confirmation, with his tariff", () => {
    expect(canOpenCardPayment(row())).toBe(true);
    expect(confirmedAmountCents(row())).toBe(11025);
    expect(canOpenCardPayment(row({ owner_confirmed_at: null }))).toBe(false);
    expect(canOpenCardPayment(row({ confirmed_total: null }))).toBe(false);
    expect(canOpenCardPayment(row({ status: "cancelled" }))).toBe(false);
    expect(
      canOpenCardPayment(row({ status: "confirmed", paid_at: "2026-12-20T19:00:00Z" })),
    ).toBe(false);
  });

  it("the confirmed tariff is validated and rounded to cents", () => {
    expect(validateConfirmedTotal(110.256)).toBe(110.26);
    expect(validateConfirmedTotal(1)).toBeNull();
    expect(validateConfirmedTotal("abc")).toBeNull();
  });

  it("checkout refuses unconfirmed requests and charges confirmed_total", () => {
    expect(checkout).toContain("canOpenCardPayment(booking)");
    expect(checkout).toContain("confirmedAmountCents(booking)");
    expect(checkout).not.toContain("quoteDirectBooking");
    expect(checkout).toContain("Plata cu cardul se deschide după confirmarea rezervării");
  });

  it("confirmation is admin-only, overlap-checked and e-mails the link", () => {
    expect(confirmFn).toContain("requireAdmin(req, corsHeaders)");
    expect(confirmFn).toContain('.from("bookings")');
    expect(confirmFn).toContain("owner_confirmed_at");
    expect(confirmFn).toContain("plata=deschisa");
    expect(confirmFn).toContain("booking_confirmed_for_payment");
  });

  it("forms never open payment on submit; only the e-mailed link does", () => {
    expect(bookingForm).not.toContain("BookingEmbeddedCheckout");
    expect(bookingForm).not.toContain("payByCard");
    expect(rezervare).not.toContain("payByCard");
    expect(rezervare).toContain('params.get("plata") === "deschisa"');
    expect(rezervare).toContain("Nu plăti nimic înainte de confirmare");
  });

  it("Admin confirms with an editable tariff; migration adds the columns", () => {
    expect(panel).toContain("confirm-booking-for-payment");
    expect(panel).toContain("Confirmă pentru plată");
    expect(migration).toContain("owner_confirmed_at");
    expect(migration).toContain("confirmed_total");
  });
});
