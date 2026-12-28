import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isGoogleReviewEligible,
  isRealGuestEmail,
  toDepartureRow,
} from "../../supabase/functions/_shared/pynbookingDepartures";

/**
 * Guard pentru sincronizarea plecărilor Pynbooking și filtrarea pe surse
 * a cererii Google: direct + email real = eligibil; Booking (alias) și
 * Airbnb = niciodată; sursă necunoscută = fail-closed; emailul OTA nu se
 * stochează; credențialele doar ca nume de secrete, niciodată în cod.
 */
const syncFn = readFileSync("supabase/functions/pynbooking-departures-sync/index.ts", "utf8");
const reviewFn = readFileSync("supabase/functions/google-review-request/index.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261228210000_sincronizare-plecari-pynbooking.sql",
  "utf8",
);

describe("filtrare pe surse Pynbooking", () => {
  it("direct + email real = eligibil Google", () => {
    expect(isGoogleReviewEligible("Individual", "oaspete@example.com")).toBe(true);
    expect(isGoogleReviewEligible("Website", "oaspete@example.com")).toBe(true);
    expect(isGoogleReviewEligible("Telefon", "oaspete@example.com")).toBe(true);
  });

  it("Booking cu alias anonim = niciodată, chiar cu format valid", () => {
    expect(isRealGuestEmail("abc123@guest.booking.com")).toBe(false);
    expect(isGoogleReviewEligible("Booking.com", "abc123@guest.booking.com")).toBe(false);
    // Nici cu un email real scăpat în profil: sursa OTA blochează.
    expect(isGoogleReviewEligible("Booking.com", "oaspete@example.com")).toBe(false);
  });

  it("Airbnb = niciodată, indiferent de email", () => {
    expect(isGoogleReviewEligible("Airbnb", "oaspete@example.com")).toBe(false);
    expect(isGoogleReviewEligible("Airbnb", "xyz@airbnbmail.com")).toBe(false);
    expect(isRealGuestEmail("xyz@airbnbmail.com")).toBe(false);
  });

  it("sursă necunoscută sau email lipsă = fail-closed", () => {
    expect(isGoogleReviewEligible("Expedia", "oaspete@example.com")).toBe(false);
    expect(isGoogleReviewEligible("Canal nou", "oaspete@example.com")).toBe(false);
    expect(isGoogleReviewEligible(null, "oaspete@example.com")).toBe(false);
    expect(isGoogleReviewEligible("Individual", "")).toBe(false);
    expect(isGoogleReviewEligible("Individual", null)).toBe(false);
  });

  it("emailul OTA nu se stochează; cel direct eligibil da", () => {
    const booking = toDepartureRow({
      id: "1088",
      checkInDate: "2026-12-28",
      checkOutDate: "2026-12-29",
      roomName: "A1-Ap. 23",
      source: "Booking.com",
      status: "Confirmata",
      guestEmail: "abc123@guest.booking.com",
    });
    expect(booking?.google_review_eligible).toBe(false);
    expect(booking?.guest_email).toBeNull();
    expect(booking?.source).toBe("Booking.com");

    const direct = toDepartureRow({
      id: 1079,
      checkInDate: "2026-12-29",
      checkOutDate: "2027-01-05",
      roomName: "Prezan",
      source: "Individual",
      status: "Confirmata",
      guestEmail: "Oaspete@Example.com",
    });
    expect(direct?.google_review_eligible).toBe(true);
    expect(direct?.guest_email).toBe("oaspete@example.com");
  });
});

describe("sincronizare plecări guard", () => {
  it("credențialele vin doar din secrete, cu numele lor, fără valori în cod", () => {
    expect(syncFn).toContain('Deno.env.get("PYNBOOKING_CLIENT_ID")');
    expect(syncFn).toContain('Deno.env.get("PYNBOOKING_CLIENT_SECRET")');
    expect(syncFn).not.toMatch(/clientSecret:\s*["'][^"']+["']/);
    expect(syncFn).toContain("configured: false");
  });

  it("citește rezervările cu sursă prin Open API și scrie idempotent", () => {
    expect(syncFn).toContain("https://api.pynbooking.com/reservation/search/");
    expect(syncFn).toContain("access-token/generate");
    expect(syncFn).toContain('onConflict: "pynbooking_reservation_id"');
    expect(syncFn).toContain("requireInternalOrAdmin");
    expect(syncFn).toContain("dry_run");
    // Upsertul nu atinge marcarea trimiterii.
    expect(syncFn).not.toContain("google_review_request_sent_at:");
  });

  it("migrarea: tabel cu sursă, RLS fără politici publice, cron înainte de recenzii", () => {
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.pms_departures");
    expect(migration).toContain("pynbooking_reservation_id text NOT NULL UNIQUE");
    expect(migration).toContain("google_review_eligible boolean NOT NULL DEFAULT false");
    expect(migration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(migration).not.toMatch(/CREATE POLICY/i);
    expect(migration).toContain("'10 7,15 * * *'");
    expect(migration).toContain("/functions/v1/pynbooking-departures-sync");
  });

  it("cererea Google: doar plecări eligibile, email reverificat, deduplicare cu site-ul", () => {
    expect(reviewFn).toContain('.eq("google_review_eligible", true)');
    expect(reviewFn).toContain("isRealGuestEmail(r.guest_email)");
    expect(reviewFn).toContain("siteKeys");
    expect(reviewFn).toContain("idempotencyKey: `google-review-pms-${row.pynbooking_reservation_id}`");
    const claimAt = reviewFn.indexOf('.from("pms_departures")\n      .update({ google_review_request_sent_at: claimedAt })');
    const sendAt = reviewFn.indexOf("google-review-pms-");
    expect(claimAt).toBeGreaterThan(-1);
    expect(sendAt).toBeGreaterThan(claimAt);
  });
});
