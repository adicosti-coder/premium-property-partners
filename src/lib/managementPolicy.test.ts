import { describe, expect, it } from "vitest";
import { calculateManagedIncome, MANAGEMENT_POLICY } from "./managementPolicy";

describe("official management policy", () => {
  it("charges Standard 20% on the 1530 euro platform payout, before owner utilities", () => {
    const result = calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120 });
    expect(result.commissionBase).toBe(1530);
    expect(result.managementFee).toBe(306);
    expect(result.ownerIncome).toBe(1104);
  });
  it("supports the official 15% lower commission", () => {
    expect(calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120, commissionRate: .15 }).managementFee).toBe(229.5);
  });
  it("allows Premium 25% on the platform payout", () => {
    expect(calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120, commissionRate: .25 }).managementFee).toBe(382.5);
  });
  it("owner utilities do not change the commission", () => {
    const without = calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 0 });
    const withUtilities = calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120 });
    expect(withUtilities.managementFee).toBe(without.managementFee);
    expect(withUtilities.ownerIncome).toBe(without.ownerIncome - 120);
  });
  it("mentions VAT separately without adding it to calculator values", () => {
    expect(calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120 }).managementFee).toBe(306);
  });
  it("cleaning paid from gross does not reduce the management commission", () => {
    const result = calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120, cleaningFromGross: 200 });
    expect(result.managementFee).toBe(306);
    expect(result.ownerIncome).toBe(904);
  });
  it("uses conservative 70% occupancy within 65–75% annual assumptions", () => {
    expect(MANAGEMENT_POLICY.occupancyDefault).toBe(.70);
    expect(MANAGEMENT_POLICY.occupancyMin).toBe(.65);
    expect(MANAGEMENT_POLICY.occupancyMax).toBe(.75);
  });
  it("uses a 12-month contract", () => expect(MANAGEMENT_POLICY.contractMonths).toBe(12));
  it("allows a 90-day trial", () => expect(MANAGEMENT_POLICY.trialDays).toBe(90));
  it("uses 30-day notice", () => expect(MANAGEMENT_POLICY.noticeDays).toBe(30));
  it("uses estimated annual net yields of 6.5–9.4%", () => {
    expect(MANAGEMENT_POLICY.yieldMin).toBe(.065);
    expect(MANAGEMENT_POLICY.yieldMax).toBe(.094);
  });
  it("uses the approved fallback of 17 active stays", () => expect(MANAGEMENT_POLICY.activeStaysFallback).toBe(17));
});