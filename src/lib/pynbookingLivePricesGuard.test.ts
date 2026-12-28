import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import {
  parseHotelInfoLivePrice,
  PYNBOOKING_HOTEL_BY_SLUG,
  validateStayDates,
} from "../../supabase/functions/_shared/pynbookingLivePrices";

/**
 * Guard prețuri live Pynbooking (28 dec 2026): mapare slug->hotelId pe
 * codurile PMS verificate, Cross Square nemapat (unitate PMS
 * neconfirmată), PRIME/Sky mapate dar fără preț până oferta e vandabilă,
 * parser fail-closed și fallback la prețul din catalog în frontend.
 */
const fn = readFileSync(
  resolve(__dirname, "../../supabase/functions/pynbooking-live-prices/index.ts"),
  "utf8",
);
const hook = readFileSync(resolve(__dirname, "../hooks/usePynbookingLivePrices.ts"), "utf8");
const guests = readFileSync(resolve(__dirname, "../pages/Guests.tsx"), "utf8");
const detail = readFileSync(resolve(__dirname, "../pages/PropertyDetail.tsx"), "utf8");

describe("Pynbooking live prices mapping", () => {
  it("16 of the 17 active stays are mapped; Cross Square stays unmapped", () => {
    expect(Object.keys(PYNBOOKING_HOTEL_BY_SLUG)).toHaveLength(16);
    expect(PYNBOOKING_HOTEL_BY_SLUG["fullview-studio-deluxe"]).toBeUndefined();
    expect(PYNBOOKING_HOTEL_BY_SLUG["prime-city-of-mara-deluxe-apartment"]?.hotelId).toBe(7961);
    expect(PYNBOOKING_HOTEL_BY_SLUG["central-modern-sky-terrace-apart-hotel"]?.hotelId).toBe(7960);
    const ids = Object.values(PYNBOOKING_HOTEL_BY_SLUG).map((m) => m.hotelId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("secrets stay server-side; frontend never sees them", () => {
    expect(fn).toContain("PYNBOOKING_CLIENT_SECRET");
    expect(hook).not.toContain("PYNBOOKING_CLIENT");
    expect(guests).not.toContain("PYNBOOKING_CLIENT");
  });

  it("currency is RON end to end, never EUR-labelled lei", () => {
    expect(fn).toContain('currency: "RON"');
    expect(fn).not.toContain('"EUR"');
    expect(hook).toContain('data.currency !== "RON"');
    expect(guests).toContain("liveLeiPerNight");
    expect(guests).toContain("lei");
    expect(detail).toContain("lei total");
    expect(detail).not.toContain("€${Math.round(livePrice.totalPrice)}");
  });

  it("list no longer filters on unproven unavailable (Valid=0)", () => {
    expect(guests).not.toContain("liveUnavailableSlugs");
  });

  it("transient unknown answers are retried once and never cached", () => {
    // 28 dec 2026, după #251: all-unknown tranzitoriu, revenit singur;
    // cererea RON dovedită corectă prin discover (HotelCurrency RON).
    expect(fn).toContain("fetchHotelInfoOnce");
    expect(fn).toContain('parseHotelInfoLivePrice(body, hotelId).status === "unknown"');
    expect(fn).toContain('parseHotelInfoLivePrice(body, hotelId).status !== "unknown"');
  });

  it("discover audit is internal-only", () => {
    expect(fn).toContain("discover");
    expect(fn).toContain("requireInternalOrAdmin");
  });
});

describe("parseHotelInfoLivePrice", () => {
  const body = (plans: Record<string, unknown>, currency = "RON") => ({
    data: {
      hotel: {
        "7373": {
          Details: { HotelCurrency: currency },
          Rooms: { "11": { ID: 11, Name: "Studio", Plans: plans } },
        },
      },
    },
  });

  it("picks the cheapest valid priced plan", () => {
    const live = parseHotelInfoLivePrice(
      body({
        "1": { ID: "1", Name: "Site", Valid: 1, HavePrice: 1, StandardPrices: { Nights: 2, TotalPrice: 720, MediumPrice: 360 } },
        "2": { ID: "2", Name: "Flex", Valid: 1, HavePrice: 1, StandardPrices: { Nights: 2, TotalPrice: 648, MediumPrice: 324 } },
        "3": { ID: "3", Name: "Invalid", Valid: 0, HavePrice: 1, StandardPrices: { Nights: 2, TotalPrice: 10, MediumPrice: 5 } },
      }),
      7373,
    );
    expect(live.status).toBe("priced");
    expect(live.totalPrice).toBe(648);
    expect(live.mediumPrice).toBe(324);
    expect(live.planName).toBe("Flex");
  });

  it("rooms without a valid priced plan = unavailable; no hotel = unknown", () => {
    expect(parseHotelInfoLivePrice(body({ "1": { Valid: 0, HavePrice: 0 } }), 7373).status).toBe("unavailable");
    expect(parseHotelInfoLivePrice({ data: { hotel: {} } }, 7373).status).toBe("unknown");
    expect(parseHotelInfoLivePrice(null, 7373).status).toBe("unknown");
  });

  it("non-RON or missing currency = unknown, fail-closed", () => {
    const plans = { "1": { Valid: 1, HavePrice: 1, StandardPrices: { Nights: 2, TotalPrice: 720, MediumPrice: 360 } } };
    expect(parseHotelInfoLivePrice(body(plans, "EUR"), 7373).status).toBe("unknown");
    const noDetails = { data: { hotel: { "7373": { Rooms: { "11": { Plans: plans } } } } } };
    expect(parseHotelInfoLivePrice(noDetails, 7373).status).toBe("unknown");
  });

  it("implausible lei prices are rejected, never shown", () => {
    for (const medium of [5, 49, 2501, 5000]) {
      const live = parseHotelInfoLivePrice(
        body({ "1": { Valid: 1, HavePrice: 1, StandardPrices: { Nights: 1, TotalPrice: medium, MediumPrice: medium } } }),
        7373,
      );
      expect(live.status).toBe("unavailable");
      expect(live.totalPrice).toBeNull();
    }
  });
});

describe("validateStayDates", () => {
  it("accepts 1-31 nights, rejects the rest", () => {
    expect(validateStayDates("2027-01-10", "2027-01-12")?.nights).toBe(2);
    expect(validateStayDates("2027-01-12", "2027-01-10")).toBeNull();
    expect(validateStayDates("2027-01-01", "2027-03-01")).toBeNull();
    expect(validateStayDates("10.01.2027", "2027-01-12")).toBeNull();
  });
});
