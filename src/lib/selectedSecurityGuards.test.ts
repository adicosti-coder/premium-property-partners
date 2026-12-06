import { describe, expect, it, vi } from "vitest";
import { MAX_REMOTE_IMAGE_BYTES, readBoundedImage, validatedImageType } from "../../supabase/functions/_shared/remoteImageValidation";
import { articleViewAddress, articleViewKey } from "../../supabase/functions/_shared/articleViewIdentity";
import { competitorFallbackHtml } from "../../supabase/functions/_shared/competitorPageFetch";

describe("selected remote image finding", () => {
  it("rejects HTML and SVG regardless of their claimed image type", () => {
    for (const text of ["<html><script>alert(1)</script>", '<svg xmlns="http://www.w3.org/2000/svg"></svg>']) {
      expect(() => validatedImageType(new TextEncoder().encode(text))).toThrow("Unsupported image content");
    }
  });
  it("derives JPEG and WebP storage types from bytes", () => {
    expect(validatedImageType(Uint8Array.from([255,216,255,...Array(12).fill(0)]))).toEqual({ ext: "jpg", contentType: "image/jpeg" });
    expect(validatedImageType(new TextEncoder().encode("RIFF0000WEBPVP8 0000"))).toEqual({ ext: "webp", contentType: "image/webp" });
  });
  it("refuses declared oversized files before reading", async () => {
    expect(MAX_REMOTE_IMAGE_BYTES).toBe(15 * 1024 * 1024);
    await expect(readBoundedImage(new Response("x", { headers: { "Content-Length": String(MAX_REMOTE_IMAGE_BYTES + 1) } }))).rejects.toThrow("Image too large");
  });
  it("refuses oversized chunked responses without a size header", async () => {
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      controller.enqueue(new Uint8Array(MAX_REMOTE_IMAGE_BYTES));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    } });
    await expect(readBoundedImage(new Response(stream))).rejects.toThrow("Image too large");
  });
});

describe("selected article counter finding", () => {
  it("ignores caller-supplied forwarding prefixes", () => {
    const h = new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.5" });
    expect(articleViewAddress(h)).toBe("203.0.113.5");
    expect(articleViewAddress(new Headers())).toBeNull();
  });
  it("deduplicates the same address daily without storing its raw value", async () => {
    const a = await articleViewKey("203.0.113.5", "test-secret", new Date("2026-12-06T12:00:00Z"));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(await articleViewKey("203.0.113.5", "test-secret", new Date("2026-12-06T23:00:00Z")));
    expect(a).not.toBe(await articleViewKey("203.0.113.5", "test-secret", new Date("2026-12-07T12:00:00Z")));
  });
});

describe("selected competitor fetch finding", () => {
  const validate = async (url: string) => new URL(url);
  it("never directly fetches an external caller-selected destination", async () => {
    const directFetch = vi.fn();
    const proxyHtml = vi.fn().mockResolvedValue("<html>competitor</html>");
    expect(await competitorFallbackHtml("https://competitor.example/page", { validate, directFetch, proxyHtml })).toContain("competitor");
    expect(directFetch).not.toHaveBeenCalled();
    expect(proxyHtml).toHaveBeenCalledWith("https://competitor.example/page");
  });
  it("fails closed when the external reader is unavailable", async () => {
    const directFetch = vi.fn();
    await expect(competitorFallbackHtml("https://competitor.example/", { validate, directFetch, proxyHtml: async () => null })).rejects.toThrow("Competitor reader unavailable");
    expect(directFetch).not.toHaveBeenCalled();
  });
  it("allows only own-site direct fallback without redirect following", async () => {
    const directFetch = vi.fn().mockResolvedValue(new Response("ours"));
    await competitorFallbackHtml("https://realtrust.ro/cazare", { validate, directFetch, proxyHtml: async () => null });
    expect(directFetch).toHaveBeenCalledWith("https://realtrust.ro/cazare", expect.objectContaining({ redirect: "manual" }));
  });
});