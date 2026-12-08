import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));
import { calculateVoiceRoiEstimate } from "./voiceBookingTools";

describe("voice ROI commission base", () => {
  it("charges 20% on platform payouts, not gross or receipts minus utilities", () => {
    const r = calculateVoiceRoiEstimate(60);
    expect(r.occupiedNights).toBe(21);
    expect(r.grossMonthly).toBe(1260);
    expect(r.managed.commissionBase).toBe(1071);
    expect(r.managed.managementFee).toBeCloseTo(214.2);
    expect(r.managed.ownerIncome).toBeCloseTo(736.8);
    expect(r.netYearly).toBe(8223);
  });
});