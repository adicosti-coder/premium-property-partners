import { describe, expect, it } from "vitest";
import { calculateManagedIncome as browserIncome } from "./managementPolicy";
import { calculateManagedIncome as edgeIncome } from "../../supabase/functions/_shared/managementPolicy";

describe.each([browserIncome, edgeIncome])("management calculator parity", (calculate) => {
  it("charges Standard 306 euros on 1530 net platform receipts", () => {
    expect(calculate({ gross: 1800, channelFees: 270, utilities: 120, commissionRate: .20 })).toMatchObject({ commissionBase: 1530, managementFee: 306, ownerIncome: 1104 });
  });
  it("charges Premium 382.50 euros without adding VAT to the estimate", () => {
    expect(calculate({ gross: 1800, channelFees: 270, utilities: 120, commissionRate: .25 })).toMatchObject({ commissionBase: 1530, managementFee: 382.5, ownerIncome: 1027.5 });
  });
  it("does not deduct owner utilities from the fee base", () => {
    expect(calculate({ gross: 1800, channelFees: 270, utilities: 500 }).managementFee).toBe(306);
  });
});