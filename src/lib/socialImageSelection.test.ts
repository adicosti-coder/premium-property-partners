import { describe, expect, it } from "vitest";
import { instagramFrame, selectSocialImage, socialImageTopic, usableSocialImage } from "../../supabase/functions/_shared/socialImageSelection";

describe("social featured image selection", () => {
  it.each([[1920, 1080], [1080, 1920], [800, 1000]])("fits Story %i×%i into 1080×1920 without clipping", (w, h) => {
    const f = instagramFrame(w, h, true);
    expect(f.width).toBe(1080);
    expect(f.height).toBe(1920);
    expect(f.imageWidth + f.x).toBeLessThanOrEqual(1080);
    expect(f.imageHeight + f.y).toBeLessThanOrEqual(1920);
    expect(f.imageWidth / f.imageHeight).toBeCloseTo(w / h, 1);
  });
  it("prefers the original OG image", () => {
    expect(selectSocialImage("Taxă hotelieră", "blog", ["https://realtrust.ro/article.jpg", "https://realtrust.ro/other.jpg"])).toBe("https://realtrust.ro/article.jpg");
  });
  it("rejects generic heroes and placeholders", () => {
    expect(selectSocialImage("Articol", "blog", ["/images/hero-optimized-1920w.webp", "/placeholder.svg", "/logo.png"])).toBeNull();
  });
  it("rejects digital locks for tax and finance articles", () => {
    expect(usableSocialImage("/assets/smart-locks.jpg", "Taxă hotelieră", "blog")).toBeNull();
    expect(usableSocialImage("/assets/smart-locks.jpg", "Smart Lock", "blog")).toContain("smart-locks.jpg");
  });
  it("uses main content image after generic metadata", () => {
    expect(selectSocialImage("Taxe", "blog", ["/images/hero-optimized.webp"], "![Formulare](/assets/documents.jpg)")).toBe("https://realtrust.ro/assets/documents.jpg");
  });
  it("associates known topics but does not invent city imagery", () => {
    expect(socialImageTopic("Taxă hotelieră / Ghid")).toBe("taxes");
    expect(socialImageTopic("Smart Lock / Check-in")).toBe("smart-lock");
    expect(socialImageTopic("ROI investiție")).toBe("finance");
    expect(socialImageTopic("Primăria Timișoara")).toBeNull();
  });
  it.each([[1920, 1080], [1080, 1920], [1080, 1080], [800, 1000], [3000, 500]])("fits all of %i×%i without clipping", (w, h) => {
    const f = instagramFrame(w, h);
    expect([1, 0.8]).toContain(f.width / f.height);
    expect(f.imageWidth + f.x).toBeLessThanOrEqual(f.width);
    expect(f.imageHeight + f.y).toBeLessThanOrEqual(f.height);
    expect(f.imageWidth / f.imageHeight).toBeCloseTo(w / h, 1);
  });
});
import { metaAspectError } from "../../supabase/functions/_shared/socialImageSelection";
describe("Meta aspect validation (36003)", () => {
  it.each([[1920, 1080], [1080, 1920], [800, 1000], [4000, 2239]])("feed frame from %i×%i is accepted", (w, h) => {
    const f = instagramFrame(w, h); expect(metaAspectError(f.width, f.height)).toBeNull();
  });
  it("story frame is 9:16 and accepted", () => { const f = instagramFrame(1920, 1080, true); expect(metaAspectError(f.width, f.height, true)).toBeNull(); });
  it("rejects landscape 16:9 for feed", () => expect(metaAspectError(1920, 1080)).not.toBeNull());
  it("rejects square for story", () => expect(metaAspectError(1080, 1080, true)).not.toBeNull());
});

const STORAGE = "https://mvzssjyzbwccioqvhjpo.supabase.co/storage/v1/object/public";

describe("blog-images photos stay publishable (og-image substring bug)", () => {
  it.each([
    `${STORAGE}/blog-images/targ-craciun-2026/casute-iluminate.jpg`,
    `${STORAGE}/blog-images/featured/regim-hotelier-iosefin-timisoara-1793082028759.png`,
    `${STORAGE}/blog-images/social/timisoara-investitii.jpg`,
    "/storage/v1/object/public/blog-images/targ-craciun-2026/piata-victoriei-noaptea.jpg",
  ])("accepts real photo %s", (url) => {
    expect(usableSocialImage(url, "Târgul de Crăciun Timișoara 2026", "blog")).toContain("blog-images/");
  });
  it("keeps the bucket name out of the placeholder decision", () => {
    expect(usableSocialImage(`${STORAGE}/blog-images-x/photo.jpg`, "Articol", "blog")).toContain("blog-images-x/photo.jpg");
  });
  it("selects a blog-images photo instead of failing with no publishable image", () => {
    expect(selectSocialImage("Târgul de Crăciun", "blog", [`${STORAGE}/blog-images/targ-craciun-2026/afumaturi.jpg`])).toBe(
      `${STORAGE}/blog-images/targ-craciun-2026/afumaturi.jpg`,
    );
  });
  it("still filters off-topic photos for tax and finance articles", () => {
    expect(usableSocialImage(`${STORAGE}/blog-images/social/smart-locks.jpg`, "Taxă hotelieră 2026", "blog")).toBeNull();
  });
});

describe("generic placeholder assets stay rejected", () => {
  it.each([
    "/og-image.jpg", "/og-image.png", "/og-default.jpg", "/placeholder.svg", "/placeholder.png",
    "/no-image.png", "/no_image.jpg", "/default-image.jpg", "/default_image.jpg", "/favicon.ico",
    "/social-preview.jpg", "/images/hero-optimized-1920w.webp", "/logo.png", "/logo-realtrust.svg",
    `${STORAGE}/blog-images/og-image.jpg`, `${STORAGE}/blog-images/placeholder.png`,
  ])("rejects %s", (url) => expect(usableSocialImage(url, "Articol", "blog")).toBeNull());
  it("rejects placeholder folders holding a real file name", () => {
    expect(usableSocialImage("/og-image/photo.jpg", "Articol", "blog")).toBeNull();
    expect(usableSocialImage("/assets/logo/icon.png", "Articol", "blog")).toBeNull();
  });
});
