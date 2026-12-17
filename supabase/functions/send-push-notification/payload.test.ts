import { describe, expect, it } from "vitest";
import { buildPropertyPushPayload, normalizePropertySlug } from "./payload.ts";

const published = { name: "Studio Cetate", location: "Cetate", slug: "studio-cetate", is_active: true, needs_review: false };

describe("property push payload", () => {
  it("uses only the stored published property", () => {
    expect(buildPropertyPushPayload(published)).toEqual({
      title: "Proprietate nouă în Cetate!",
      body: "Studio Cetate",
      url: "/proprietate/studio-cetate",
      tag: "property-studio-cetate",
    });
  });
  it("refuses unpublished, under-review or missing properties", () => {
    expect(buildPropertyPushPayload({ ...published, is_active: false })).toBeNull();
    expect(buildPropertyPushPayload({ ...published, needs_review: true })).toBeNull();
    expect(buildPropertyPushPayload(null)).toBeNull();
  });
  it("rejects slugs that are not plain identifiers", () => {
    expect(normalizePropertySlug("../admin")).toBeNull();
    expect(normalizePropertySlug("https://evil.example")).toBeNull();
    expect(normalizePropertySlug(" Studio-Cetate ")).toBe("studio-cetate");
  });
});
