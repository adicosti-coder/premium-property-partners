import { describe, expect, it } from "vitest";
import { cloudinarySrcSet, cloudinaryUrl } from "./cloudinaryUrl";

describe("cloudinaryUrl", () => {
  it("serves Booking.com CDN images direct, Cloudinary fetch fails them with 400", () => {
    const src = "https://cf.bstatic.com/xdata/images/hotel/max1024x768/949016539.jpg?k=abc&o=";
    expect(cloudinaryUrl(src, { width: 640 })).toBe(src);
    expect(cloudinarySrcSet(src)).toContain(`${src} 320w`);
  });

  it("still routes other public images through Cloudinary fetch", () => {
    expect(cloudinaryUrl("https://example.com/a.jpg", { width: 640 })).toContain(
      "res.cloudinary.com/dbuymy7tn/image/fetch/f_auto,q_auto,w_640/https://example.com/a.jpg",
    );
  });
});
