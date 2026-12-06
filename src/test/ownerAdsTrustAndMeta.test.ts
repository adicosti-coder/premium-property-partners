import { describe, it, expect } from "vitest";
import { qualifiedEventId, fbcFromFbclid, isQualifiedStage } from "../../supabase/functions/_shared/metaQualifiedLead";
import { isPublishableCaseStudy, isPublishableFounderMedia } from "@/lib/ownerAdsProof";

describe("qualified lead stages for Meta", () => {
  it("uses one stable id per lead and stage", () => {
    expect(qualifiedEventId("abc", "contract")).toBe("ql:abc:contract");
    expect(isQualifiedStage("offer_sent")).toBe(true);
    expect(isQualifiedStage("purchase")).toBe(false);
  });
  it("rebuilds the click id only from a valid fbclid", () => {
    expect(fbcFromFbclid("IwAR1234567890", "2026-12-01T10:00:00Z")).toBe(`fb.1.${Date.parse("2026-12-01T10:00:00Z")}.IwAR1234567890`);
    expect(fbcFromFbclid("bad id!", "2026-12-01T10:00:00Z")).toBeUndefined();
  });
});

describe("proof sections need real material", () => {
  it("hides a case study without owner consent", () => {
    expect(isPublishableCaseStudy({ ownerConsentRef: "", rooms: 2, zone: "Iosefin", year: 2025, classicRentMonthly: 400, netMonthlyWithUs: 700 })).toBe(false);
    expect(isPublishableCaseStudy(null)).toBe(false);
  });
  it("hides the founder section without a photo or video", () => {
    expect(isPublishableFounderMedia({ name: "Adrian Costi", roleRo: "", roleEn: "" })).toBe(false);
  });
});
