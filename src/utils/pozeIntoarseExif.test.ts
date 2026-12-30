import { describe, expect, it } from "vitest";
import { stripWebpMetadata } from "../../supabase/functions/_shared/webpStripExif";
import { storageImage } from "./supabaseImage";
import { hasExifOrientation } from "./imageCompression";

function chunk(type: string, payload: number[]): number[] {
  const size = payload.length;
  const bytes = [
    ...type.split("").map((c) => c.charCodeAt(0)),
    size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >> 24) & 0xff,
    ...payload,
  ];
  if (size % 2) bytes.push(0);
  return bytes;
}

function webpWithExif(): Uint8Array {
  // VP8X with EXIF flag (0x08) set, a VP8L chunk, then an EXIF chunk
  // carrying Orientation=6 — the Publi24 shape that displayed rotated.
  const vp8x = chunk("VP8X", [0x08, 0, 0, 0, 43, 1, 0, 143, 1, 0]);
  const vp8l = chunk("VP8L", [0x2f, 0x10, 0x20, 0x30]);
  const exif = chunk("EXIF", [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]);
  const body = [...vp8x, ...vp8l, ...exif];
  const riffSize = 4 + body.length;
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46,
    riffSize & 0xff, (riffSize >> 8) & 0xff, (riffSize >> 16) & 0xff, (riffSize >> 24) & 0xff,
    0x57, 0x45, 0x42, 0x50,
    ...body,
  ]);
}

describe("poze întoarse din EXIF rezidual", () => {
  it("scoate chunk-ul EXIF din WebP fără să atingă pixelii", () => {
    const original = webpWithExif();
    const stripped = stripWebpMetadata(original);
    const text = String.fromCharCode(...stripped);
    expect(text).not.toContain("EXIF");
    expect(text).toContain("VP8L");
    // VP8X EXIF flag cleared
    expect(stripped[20] & 0x08).toBe(0);
    // RIFF size matches the new length
    const riffSize = stripped[4] | (stripped[5] << 8) | (stripped[6] << 16) | (stripped[7] << 24);
    expect(riffSize).toBe(stripped.byteLength - 8);
  });

  it("lasă neschimbat WebP fără EXIF și non-WebP", () => {
    const plain = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(stripWebpMetadata(plain)).toBe(plain);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    expect(stripWebpMetadata(jpeg)).toBe(jpeg);
  });

  it("detectează orientarea EXIF din WebP și JPEG", () => {
    expect(hasExifOrientation(webpWithExif())).toBe(true);
    expect(hasExifOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBe(false);
  });

  it("afișează pozele din storage prin Cloudinary a_ignore, nu prin render-ul care aplică EXIF", () => {
    const src = "https://mvzssjyzbwccioqvhjpo.supabase.co/storage/v1/object/public/property-images/abc/optimized-1.jpg";
    const url = storageImage(src, { width: 400 });
    expect(url).toContain("res.cloudinary.com");
    expect(url).toContain("a_ignore");
    expect(url).not.toContain("/render/image/");
    expect(storageImage("https://example.com/x.jpg")).toBe("https://example.com/x.jpg");
  });
});
