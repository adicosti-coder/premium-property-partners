import { describe, expect, it } from "vitest";
import { isApprovedListingImportUrl } from "./listingImportHosts";

describe("isApprovedListingImportUrl", () => {
  it("accepts approved listing portals and their subdomains", () => {
    for (const url of [
      "https://www.olx.ro/d/oferta/apartament-ID1.html",
      "https://www.imobiliare.ro/vanzare-apartamente/timisoara/x",
      "https://publi24.ro/anunturi/imobiliare/x",
      "https://www.booking.com/hotel/ro/x.html",
      "https://www.airbnb.com/rooms/1",
    ]) expect(isApprovedListingImportUrl(url)).toBe(true);
  });

  it("refuses any other destination", () => {
    for (const url of [
      "https://example.com/anunt",
      "https://olx.ro.evil.io/x",
      "https://evilolx.ro/x",
      "ftp://www.olx.ro/x",
      "not a url",
      undefined,
    ]) expect(isApprovedListingImportUrl(url)).toBe(false);
  });
});
