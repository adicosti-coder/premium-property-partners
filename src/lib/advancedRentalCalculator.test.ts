import { describe, expect, it } from "vitest";
import { calculateAdvancedSimulation, calculateProfitSimulation } from "./rentalSimulation";
import { calculateHotelNetIncome } from "./managementPolicy";

const input = { classicRent: 500, daysPerMonth: 30, nightlyRate: 60, occupancyWithoutSystem: 100, occupancyUpliftWithSystem: 0, rateUpliftWithSystem: 0, platformCommission: 15, paymentProcessingFee: 0, cleaningCostPerStay: 25, averageStayDuration: 3, monthlyFixedCosts: 120, managementFee: 20 };
describe("advanced calculator parity", () => {
  it("matches the profit calculator and common policy on identical accommodation inputs", () => {
    // The advanced calculator caps simulated occupancy at 95%; use 90% for parity.
    const r = calculateAdvancedSimulation({ ...input, occupancyWithoutSystem: 90 });
    const p = calculateProfitSimulation({ adr: 60, occupancy: 90, platformFee: 15, managementFee: 20, cleaningCost: 25, avgStayDuration: 3, monthlyFixedCosts: 120 });
    const shared = calculateHotelNetIncome({ gross: 1620, channelFees: 243, utilities: 120 });
    expect(r.managed.managementCost).toBeCloseTo(275.4);
    expect(r.managed.netProfit).toBeCloseTo(912.888);
    expect(r.managed.netProfit).toBe(p.netProfit);
    expect(r.managed.netProfit).toBe(shared.netIncome);
    expect(r.netWithSystem).toBe(913);
  });
  it("never deducts guest cleaning in either self-managed or RealTrust scenarios", () => {
    const low = calculateAdvancedSimulation(input);
    const high = calculateAdvancedSimulation({ ...input, cleaningCostPerStay: 100 });
    expect(low.netWithoutSystem).toBe(1410);
    expect(high.netWithoutSystem).toBe(low.netWithoutSystem);
    expect(high.netWithSystem).toBe(low.netWithSystem);
    expect(high.managed.commissionBase).toBe(low.managed.commissionBase);
    expect(high.managed.cleaningCosts).toBe(0);
  });
  it("keeps separate processing costs and utilities outside the management fee base", () => {
    const r = calculateAdvancedSimulation({ ...input, occupancyWithoutSystem: 90, paymentProcessingFee: 3 });
    expect(r.managed.commissionBase).toBe(1377);
    expect(r.managed.managementCost).toBeCloseTo(275.4);
    expect(r.managed.paymentCost).toBeCloseTo(48.6);
    expect(r.managed.netProfit).toBeCloseTo(867.69);
  });
});