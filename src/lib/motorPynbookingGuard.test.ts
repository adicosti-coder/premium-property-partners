import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the 28 Dec 2026 Pynbooking engine mapping: 15 of the 17 active
 * stays link to their verified `*.pynbooking.direct` booking engine instead
 * of sending the guest to Booking.com. PRIME CITY of MARA (M9 Ap.28, no room
 * type) and Sky Terrace (Lazar, no direct rate/availability) stay on their
 * Booking.com link until their PMS offer is sellable — never link a
 * non-sellable engine publicly.
 */
const catalog = readFileSync(resolve(__dirname, "../data/properties.ts"), "utf8");

interface Entry {
  slug: string;
  isActive: boolean;
  bookingUrl: string;
}

const entries: Entry[] = [...catalog.matchAll(/slug: "([^"]+)",([\s\S]*?)(?=\n  \},)/g)].map(
  (match) => ({
    slug: match[1],
    isActive: !/isActive: false/.test(match[2]),
    bookingUrl: match[2].match(/bookingUrl: "([^"]+)"/)?.[1] ?? "",
  }),
);

const ENGINE_LINKS: Record<string, string> = {
  "dorobantilor-residence-apart-hotel": "https://cross-square-house.pynbooking.direct/",
  "morning-sun-deluxe-apart-hotel": "https://nordone.pynbooking.direct/",
  "lirei-deluxe-central-residence-apart-hotel": "https://denya-forest-5.pynbooking.direct/",
  "ateneo-trevi-2-deluxe-terrace-apart-hotel": "https://ateneo-2.pynbooking.direct/",
};

const WAITING_PMS_CONFIG = ["prime-city-of-mara-deluxe-apartment", "central-modern-sky-terrace-apart-hotel"];

describe("Pynbooking booking engine mapping", () => {
  it("15 of the 17 active stays link to the Pynbooking engine", () => {
    const active = entries.filter((entry) => entry.isActive);
    expect(active).toHaveLength(17);
    const withEngine = active.filter((entry) => entry.bookingUrl.includes(".pynbooking.direct/"));
    expect(withEngine).toHaveLength(15);
  });

  it("the four stays mapped on 28 Dec 2026 keep their verified engine links", () => {
    for (const [slug, url] of Object.entries(ENGINE_LINKS)) {
      expect(entries.find((entry) => entry.slug === slug)?.bookingUrl, slug).toBe(url);
    }
  });

  it("PRIME and Sky Terrace stay unlinked until their PMS offer is sellable", () => {
    for (const slug of WAITING_PMS_CONFIG) {
      const entry = entries.find((candidate) => candidate.slug === slug);
      expect(entry?.bookingUrl, slug).not.toContain("pynbooking.direct");
    }
    expect(catalog).toContain("În așteptare configurare PMS");
  });
});
