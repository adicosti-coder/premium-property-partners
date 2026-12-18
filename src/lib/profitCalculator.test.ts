import { describe, expect, it } from "vitest";
import { calculateProfitSimulation } from "./rentalSimulation";

const input = { adr: 60, occupancy: 100, platformFee: 15, managementFee: 20, cleaningCost: 25, avgStayDuration: 3, monthlyFixedCosts: 120 };
describe("profit calculator guest-paid cleaning", () => {
  it("uses 1800 accommodation gross and charges 306 on 1530 net receipts", () => {
    expect(calculateProfitSimulation(input)).toMatchObject({ grossRevenue: 1800, commissionBase: 1530, managementCost: 306, cleaningCosts: 0, netProfit: 1026.72, yearlyNet: 12320.64 });
  });
  it("keeps guest cleaning outside both accommodation receipts and owner costs", () => {
    const r = calculateProfitSimulation(input);
    expect(r.guestCleaningCharges).toBe(250);
    const higherCleaning = calculateProfitSimulation({ ...input, cleaningCost: 60 });
    expect(higherCleaning.guestCleaningCharges).toBe(600);
    expect(higherCleaning.grossRevenue).toBe(1800);
    expect(higherCleaning.managementCost).toBe(306);
    expect(higherCleaning.netProfit).toBeCloseTo(1026.72);
  });
  it("supports Premium 25% without adding numeric VAT", () => {
    expect(calculateProfitSimulation({ ...input, managementFee: 25 })).toMatchObject({ managementCost: 382.5, netProfit: 955.575 });
  });
});