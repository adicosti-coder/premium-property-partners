import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The two newest stays (PRIME CITY of MARA, Sky Terrace) showed the
// placeholder on the phone although their photos exist: their Booking.com
// CDN images fail through Cloudinary fetch, and the CSP did not allow the
// Booking CDN direct either. Guard both repairs.
describe("image fallback guard", () => {
  it("OptimizedImage retries the original URL direct before the placeholder", () => {
    const src = readFileSync("src/components/OptimizedImage.tsx", "utf8");
    expect(src).toContain("useDirectFallback");
    expect(src).toContain("cdnSrc !== safeSrc");
  });

  it("CSP allows Booking.com CDN images direct", () => {
    const headers = readFileSync("public/_headers", "utf8");
    expect(headers).toContain("img-src");
    expect(headers).toContain("https://cf.bstatic.com");
  });
});
