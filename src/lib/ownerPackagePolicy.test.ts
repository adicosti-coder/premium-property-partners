import { describe, expect, it } from "vitest";
import { OWNER_PACKAGES, GUEST_RESPONSE_MAX_MINUTES, GUEST_RESPONSE_START_HOUR, GUEST_RESPONSE_END_HOUR } from "./ownerPackagePolicy";

describe("approved package differences", () => {
  it("keeps Starter at 15% with owner collection and no upgraded operations", () => {
    expect(OWNER_PACKAGES.starter).toEqual({ commission: 0.15, cleaningCoordination: false, ownerCollects: true, dynamicPricing: false, premiumChannels: false, liveReports: false, smartLock: false, dedicatedManager: false });
  });
  it("keeps Essential at 18% with coordinated cleaning but standard listing and reporting", () => {
    expect(OWNER_PACKAGES.essential).toEqual({ commission: 0.18, cleaningCoordination: true, ownerCollects: true, dynamicPricing: false, premiumChannels: false, liveReports: false, smartLock: false, dedicatedManager: false });
  });
  it("includes pricing, smart lock, premium channels and live reports at 20%", () => {
    expect(OWNER_PACKAGES.standard).toEqual({ commission: 0.20, cleaningCoordination: true, ownerCollects: true, dynamicPricing: true, premiumChannels: true, liveReports: true, smartLock: true, dedicatedManager: false });
  });
  it("adds a dedicated manager and collector account at 25%", () => {
    expect(OWNER_PACKAGES.premium).toEqual({ ...OWNER_PACKAGES.standard, commission: 0.25, ownerCollects: false, dedicatedManager: true });
  });
  it("limits regular guest replies to under one hour during 08:00–22:00", () => {
    expect([GUEST_RESPONSE_MAX_MINUTES, GUEST_RESPONSE_START_HOUR, GUEST_RESPONSE_END_HOUR]).toEqual([60, 8, 22]);
  });
});