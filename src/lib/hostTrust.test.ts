import { describe, expect, it } from "vitest";
import { hostTrustSentence, hostTrustUpdatedLabel } from "./businessFacts";

describe("host trust sentence", () => {
  it("uses the approved wording in RO and EN", () => {
    expect(hostTrustSentence("ro")).toBe("Scor de gazdă 9,7/10 pe Booking.com, din 566 de evaluări pe 17 proprietăți administrate. Superhost pe Airbnb.");
    expect(hostTrustSentence("en")).toBe("Booking.com host score 9.7/10, from 566 reviews across 17 managed properties. Airbnb Superhost.");
    expect(hostTrustUpdatedLabel("ro")).toBe("actualizat decembrie 2026");
  });
});
