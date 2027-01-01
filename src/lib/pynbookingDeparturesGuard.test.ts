import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  departureSearchRequest,
  googleReviewDelayDays,
  isGoogleReviewEligible,
  isRealGuestEmail,
  sanitizePynbookingError,
  sourceLabels,
  syncWindow,
  toDepartureRow,
} from "../../supabase/functions/_shared/pynbookingDepartures";

/**
 * Guard pentru sincronizarea plecărilor Pynbooking și filtrarea pe surse
 * a cererii Google: direct sau Booking cu email personal real = eligibil
 * (Booking a doua zi); aliasul Booking respins; Airbnb/Expedia/necunoscut
 * = niciodată; emailul neeligibililor nu se stochează; suprimarea STOP
 * respectată; credențialele doar ca nume de secrete, niciodată în cod.
 */
const syncFn = readFileSync("supabase/functions/pynbooking-departures-sync/index.ts", "utf8");
const reviewFn = readFileSync("supabase/functions/google-review-request/index.ts", "utf8");
const reviewShared = readFileSync("supabase/functions/_shared/googleReviewRequest.ts", "utf8");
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

  it("Booking cu email personal din check-in = eligibil, a doua zi", () => {
    expect(isGoogleReviewEligible("Booking.com", "oaspete@example.com")).toBe(true);
    expect(googleReviewDelayDays("Booking.com")).toBe(1);
    expect(googleReviewDelayDays("Individual")).toBe(0);
    expect(googleReviewDelayDays("Airbnb")).toBeNull();
    expect(googleReviewDelayDays("Expedia")).toBeNull();
  });

  it("Booking cu alias anonim = niciodată, chiar cu format valid", () => {
    expect(isRealGuestEmail("abc123@guest.booking.com")).toBe(false);
    expect(isGoogleReviewEligible("Booking.com", "abc123@guest.booking.com")).toBe(false);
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

  it("aliasul și emailul Airbnb nu se stochează; cel eligibil da", () => {
    const bookingAlias = toDepartureRow({
      id: "1088",
      checkInDate: "2026-12-28",
      checkOutDate: "2026-12-29",
      roomName: "A1-Ap. 23",
      source: "Booking.com",
      status: "Confirmata",
      guestEmail: "abc123@guest.booking.com",
    });
    expect(bookingAlias?.google_review_eligible).toBe(false);
    expect(bookingAlias?.guest_email).toBeNull();
    expect(bookingAlias?.source).toBe("Booking.com");

    const bookingPersonal = toDepartureRow({
      id: "1040",
      checkInDate: "2026-12-27",
      checkOutDate: "2026-12-29",
      roomName: "A1-Ap. 23",
      source: "Booking.com",
      status: "Confirmata",
      guestEmail: "Oaspete@Example.com",
    });
    expect(bookingPersonal?.google_review_eligible).toBe(true);
    expect(bookingPersonal?.guest_email).toBe("oaspete@example.com");

    const airbnb = toDepartureRow({
      id: "1079",
      checkInDate: "2026-12-29",
      checkOutDate: "2027-01-05",
      roomName: "Prezan",
      source: "Airbnb",
      status: "Confirmata",
      guestEmail: "oaspete@example.com",
    });
    expect(airbnb?.google_review_eligible).toBe(false);
    expect(airbnb?.guest_email).toBeNull();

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
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.google_review_suppression");
    expect(migration).toContain("'10 7,15 * * *'");
    expect(migration).toContain("/functions/v1/pynbooking-departures-sync");
  });

  it("cererea Google: eligibilitate reverificată, Booking a doua zi, suprimare, deduplicare", () => {
    expect(reviewFn).toContain('.eq("google_review_eligible", true)');
    expect(reviewFn).toContain("isGoogleReviewEligible(r.source, r.guest_email)");
    expect(reviewFn).toContain("googleReviewDelayDays(r.source) === 1 && r.check_out !== from");
    expect(reviewFn).toContain('.from("google_review_suppression")');
    expect(reviewFn).toContain("isSuppressed(r.guest_email)");
    expect(reviewFn).toContain("!isSuppressed(r.guest_email)");
    expect(reviewShared).toContain("răspundeți cu STOP");
    expect(reviewShared).toContain("GOOGLE_REVIEW_OPPOSITION_TEXT");
    expect(reviewFn).toContain("siteKeys");
    expect(reviewFn).toContain("idempotencyKey: `google-review-pms-${row.pynbooking_reservation_id}`");
    const claimAt = reviewFn.indexOf('.from("pms_departures")\n      .update({ google_review_request_sent_at: claimedAt })');
    const sendAt = reviewFn.indexOf("google-review-pms-");
    expect(claimAt).toBeGreaterThan(-1);
    expect(sendAt).toBeGreaterThan(claimAt);
  });
});

describe("fereastra de căutare Pynbooking (400 pe trecut, 28 Dec 2026)", () => {
  it("căutarea pornește de azi, niciodată din trecut", () => {
    expect(departureSearchRequest("2026-12-28")).toEqual({ date: "2026-12-28", days: 3 });
  });

  it("fereastra de scriere prinde ieri, azi și mâine", () => {
    expect(syncWindow("2026-12-28")).toEqual({ from: "2026-12-27", to: "2026-12-29" });
    expect(syncWindow("2027-01-01")).toEqual({ from: "2026-12-31", to: "2027-01-02" });
  });

  it("funcția nu mai cere o dată în trecut și întoarce etichetele de sursă", () => {
    expect(syncFn).toContain("departureSearchRequest(today)");
    expect(syncFn).not.toContain("- 3 * 24");
    expect(syncFn).toContain("sources: sourceLabels(rows)");
    expect(syncFn).toContain("sanitizePynbookingError");
  });

  it("etichetele sunt unice, sortate, fără date personale", () => {
    expect(
      sourceLabels([
        { source: "Booking.com" },
        { source: "Individual" },
        { source: "Booking.com" },
        { source: null },
        { source: " Airbnb " },
      ]),
    ).toEqual(["Airbnb", "Booking.com", "Individual"]);
  });

  it("detaliul erorii e vizibil, dar fără emailuri sau tokenuri", () => {
    expect(
      sanitizePynbookingError(400, JSON.stringify({ message: "date must not be in the past" })),
    ).toBe("pynbooking 400: date must not be in the past");
    const cleaned = sanitizePynbookingError(
      400,
      "invalid for oaspete@example.com token abcdefghijklmnopqrstuvwxyz0123456789",
    );
    expect(cleaned).not.toContain("oaspete@example.com");
    expect(cleaned).not.toContain("abcdefghijklmnopqrstuvwxyz0123456789");
    expect(sanitizePynbookingError(500, "")).toBe("pynbooking 500");
  });
});

describe("țară/limbă oaspete", () => {
  it("doar la eligibili, ca emailul", () => {
    const ok = toDepartureRow({ id: "1", checkOutDate: "2027-01-02", source: "Booking.com", status: "Confirmata", guestEmail: "o@example.com", country: "RS", language: "sr" });
    expect(ok?.guest_country).toBe("RS"); expect(ok?.guest_language).toBe("sr");
    const no = toDepartureRow({ id: "2", checkOutDate: "2027-01-02", source: "Airbnb", status: "Confirmata", guestEmail: "o@example.com", country: "RS", language: "sr" });
    expect(no?.guest_country).toBeNull(); expect(no?.guest_language).toBeNull();
  });
});
