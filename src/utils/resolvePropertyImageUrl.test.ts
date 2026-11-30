import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    storage: {
      from: () => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://storage.example/property-images/${path}` } }),
      }),
    },
  },
}));

import { resolvePropertyImageUrl } from "./resolvePropertyImageUrl";

describe("property gallery image addresses", () => {
  it("preserves a Sunset CDN pointer instead of turning it into a storage path", () => {
    const url = "/__l5e/assets-v1/51fc01d5-4037-4448-b27b-cbd19847009d/sunset-studio-01.webp";
    expect(resolvePropertyImageUrl(url)).toBe(url);
  });
  it("still resolves bucket-relative property images", () => {
    expect(resolvePropertyImageUrl("static/fructus/01.jpg"))
      .toBe("https://storage.example/property-images/static/fructus/01.jpg");
  });
});