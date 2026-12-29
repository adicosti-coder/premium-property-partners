import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the Pynbooking engine mapping: since 29 Dec 2026 all 17 active
 * stays link to their verified `*.pynbooking.direct` booking engine instead
 * of sending the guest to Booking.com. PRIME CITY of MARA (M9 Ap.28) and
 * Sky Terrace (Lazar) were the last two: room types configured and mapped
 * in the PMS, both public engine pages verified with price and booking
 * button before linking.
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
  "prime-city-of-mara-deluxe-apartment": "https://m9-ap28.pynbooking.direct/",
  "central-modern-sky-terrace-apart-hotel": "https://lazar.pynbooking.direct/",
};

describe("Pynbooking booking engine mapping", () => {
  it("all 17 active stays link to the Pynbooking engine", () => {
    const active = entries.filter((entry) => entry.isActive);
    expect(active).toHaveLength(17);
    const withEngine = active.filter((entry) => entry.bookingUrl.includes(".pynbooking.direct/"));
    expect(withEngine).toHaveLength(17);
  });

  it("the stays mapped on 28–29 Dec 2026 keep their verified engine links", () => {
    for (const [slug, url] of Object.entries(ENGINE_LINKS)) {
      expect(entries.find((entry) => entry.slug === slug)?.bookingUrl, slug).toBe(url);
    }
  });

  it("no active stay still waits for PMS configuration", () => {
    expect(catalog).not.toContain("În așteptare configurare PMS");
  });
});
