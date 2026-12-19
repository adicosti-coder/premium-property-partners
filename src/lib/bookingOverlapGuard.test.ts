import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Occupied nights come from admin-only booking records. The public booking
// endpoint may answer "already booked" only to a caller that passed the
// anti-robot check, never before it.
describe("submit-booking-request occupied-nights check", () => {
  const source = readFileSync("supabase/functions/submit-booking-request/index.ts", "utf8");

  it("reads booking records only after the anti-robot gate has rejected unverified callers", () => {
    const gate = source.indexOf("if (captcha !== \"ok\" && !previewAdminBypass)");
    const bookingsRead = source.indexOf('.from("bookings")');
    expect(gate).toBeGreaterThan(-1);
    expect(bookingsRead).toBeGreaterThan(gate);
    expect(source.match(/\.from\("bookings"\)/g)).toHaveLength(1);
  });
});
