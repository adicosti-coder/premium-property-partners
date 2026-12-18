import { describe, expect, it } from "vitest";
import {
  calculateClassicNetIncome,
  calculateHotelNetIncome,
  calculateClassicNetIncome,
  calculateHotelNetIncome,
  calculateManagedIncome,
  netDefinitionText,
  netDefinitionText,
  contractTermsText,
  isApprovedCommissionPercent,
  MANAGEMENT_PACKAGES,
  MANAGEMENT_POLICY,
  managementPackageForPercent,
  PHOTO_SESSION_GRID,
  photoOwnerShareEur,
  photoSessionForRooms,
} from "./managementPolicy";
import { OWNER_RESPONSE_MAX_WORKING_HOURS } from "./businessFacts";

describe("official management policy", () => {
  it("responds to owner enquiries within a maximum of 24 working hours", () => {
    expect(OWNER_RESPONSE_MAX_WORKING_HOURS).toBe(24);
  });
  it("keeps management commission within the confirmed 15–25% range", () => {
    expect(MANAGEMENT_POLICY.commissionMin).toBe(0.15);
    expect(MANAGEMENT_POLICY.commissionMax).toBe(0.25);
  });
  it("charges Standard 20% on the 1530 euro platform payout, before owner utilities", () => {
    const result = calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120 });
    expect(result.commissionBase).toBe(1530);
    expect(result.managementFee).toBe(306);
    expect(result.ownerIncome).toBe(1104);
  });
  it("supports the official 15% lower commission", () => {
    expect(calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120, commissionRate: .15 }).managementFee).toBe(229.5);
  });
  it("keeps the annual 16800 euro example consistent before VAT and taxes", () => {
    expect(calculateManagedIncome({ gross: 16800, channelFees: 2520, utilities: 2400 })).toMatchObject({ commissionBase: 14280, managementFee: 2856, ownerIncome: 9024 });
  });
  it("balances the illustrative monthly report with 18% channels and owner costs", () => {
    const r = calculateManagedIncome({ gross: 2230, channelFees: 401.4, utilities: 380 });
    expect(r.commissionBase).toBeCloseTo(1828.6);
    expect(r.managementFee).toBeCloseTo(365.72);
    expect(r.ownerIncome).toBeCloseTo(1082.88);
  });
  it("balances the 130 euro owner-utility contract report without reducing the fee", () => {
    expect(calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 130 })).toMatchObject({ commissionBase: 1530, managementFee: 306, ownerIncome: 1094 });
  });
  it("recalculates the existing annual Essential example including all listed owner costs", () => {
    const r = calculateManagedIncome({ gross: 13731, channelFees: 2060, utilities: 1440, commissionRate: .18, otherCosts: 1625 + 480 + 720 });
    expect(r.commissionBase).toBe(11671);
    expect(r.managementFee).toBeCloseTo(2100.78);
    expect(r.ownerIncome).toBeCloseTo(5305.22);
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
  it("starts with an initial 90-day launch period, not a trial", () => { expect(MANAGEMENT_POLICY.launchDays).toBe(90); expect("trialDays" in MANAGEMENT_POLICY).toBe(false); });
  it("keeps 9 months after launch within the 12-month total", () => expect(MANAGEMENT_POLICY.postLaunchMonths).toBe(9));
  it("renews for 12-month periods", () => expect(MANAGEMENT_POLICY.renewalMonths).toBe(12));
  it("charges a fixed 250 EUR + VAT launch exit fee during the first 90 days", () => {
    expect(MANAGEMENT_POLICY.launchExitFeeEur).toBe(250);
    expect(contractTermsText.ro.exit).toContain("250 EUR + TVA");
    expect(contractTermsText.en.exit).toContain("EUR 250 + VAT");
    expect(contractTermsText.ro.exit).not.toContain("proporțional");
    expect(contractTermsText.en.exit).not.toContain("pro rata");
  });
  it("charges no exit fee after the 90-day launch period", () => {
    expect("exitFeeCapMonths" in MANAGEMENT_POLICY).toBe(false);
    expect(contractTermsText.ro.exit).toContain("După 90 de zile: denunțare fără nicio taxă de ieșire");
    expect(contractTermsText.en.exit).toContain("After 90 days: termination with no exit fee");
    expect(contractTermsText.ro.exit).not.toMatch(/comision(ul)? lunar mediu/);
    expect(contractTermsText.en.exit).not.toMatch(/average monthly commission/);
  });
  it("presents the launch fee as cost recovery, not a penalty, with its exemptions", () => {
    expect(contractTermsText.ro.exit).toContain("recuperează costurile de lansare");
    expect(contractTermsText.ro.exit).toContain("nu o penalitate");
    for (const x of ["culpa RealTrust", "forță majoră de peste 60 de zile", "vânzarea dovedită", "neprelungirea la termen"]) expect(contractTermsText.ro.exit).toContain(x);
    expect(contractTermsText.en.exit).toContain("not a penalty");
  });
  it("keeps the 30-day written notice and the no-fee timely non-renewal", () => {
    expect(contractTermsText.ro.exit).toContain("Preaviz scris 30 de zile");
    expect(contractTermsText.ro.exit).toContain("nu atrage nicio taxă");
    expect(contractTermsText.en.exit).toContain("30 days' written notice");
    expect(contractTermsText.en.exit).toContain("carries no fee");
  });
  it("pays Premium in 3 working days and other invoices in 5", () => { expect(MANAGEMENT_POLICY.premiumPayoutWorkingDays).toBe(3); expect(MANAGEMENT_POLICY.invoicePaymentWorkingDays).toBe(5); expect(MANAGEMENT_POLICY.statementDay).toBe(10); });
  it("uses 30-day notice", () => expect(MANAGEMENT_POLICY.noticeDays).toBe(30));
  it("uses estimated annual net yields of 6.5–9.4%", () => {
    expect(MANAGEMENT_POLICY.yieldMin).toBe(.065);
    expect(MANAGEMENT_POLICY.yieldMax).toBe(.094);
  });
  it("uses the approved fallback of 19 active stays", () => expect(MANAGEMENT_POLICY.activeStaysFallback).toBe(19));
  it("charges EUR 0 setup/onboarding, as promised on the site", () => {
    expect(MANAGEMENT_POLICY.setupFeeEur).toBe(0);
  });
});

describe("approved management packages", () => {
  it("offers exactly Starter 15%, Esențial 18%, Standard 20% and Premium 25%, ascending", () => {
    expect(MANAGEMENT_PACKAGES.map((p) => [p.name, p.commissionPercent])).toEqual([
      ["Starter", 15],
      ["Esențial", 18],
      ["Standard", 20],
      ["Premium", 25],
    ]);
  });
  it("resolves each approved percent to its named package", () => {
    expect(managementPackageForPercent(15)?.name).toBe("Starter");
    expect(managementPackageForPercent(18)?.name).toBe("Esențial");
    expect(managementPackageForPercent(20)?.name).toBe("Standard");
    expect(managementPackageForPercent(25)?.name).toBe("Premium");
    expect(managementPackageForPercent("20")?.name).toBe("Standard");
  });
  it("rejects every commission outside the approved packages", () => {
    for (const bad of [0, 10, 14, 16, 17, 19, 21, 24, 26, 50, -15, 15.5, NaN, Infinity, null, undefined, "", "abc", true, {}]) {
      expect(managementPackageForPercent(bad)).toBeNull();
      expect(isApprovedCommissionPercent(bad)).toBe(false);
    }
    for (const good of [15, 18, 20, 25]) expect(isApprovedCommissionPercent(good)).toBe(true);
  });
});

describe("professional photo grid (50/50, never included)", () => {
  it("totals 150/200/300 EUR + VAT with owner halves of 75/100/150 EUR", () => {
    expect(PHOTO_SESSION_GRID.map((t) => [t.rooms, t.totalEur, t.ownerShareEur])).toEqual([
      [1, 150, 75],
      [2, 200, 100],
      [3, 300, 150],
    ]);
    for (const tier of PHOTO_SESSION_GRID) expect(tier.ownerShareEur * 2).toBe(tier.totalEur);
  });
  it("maps room counts to tiers, with 3+ rooms on the top tier", () => {
    expect(photoSessionForRooms(1)).toMatchObject({ label: "Studio / 1 cameră", totalEur: 150, ownerShareEur: 75 });
    expect(photoSessionForRooms(2)).toMatchObject({ label: "2 camere", totalEur: 200, ownerShareEur: 100 });
    expect(photoSessionForRooms(3)).toMatchObject({ label: "3+ camere", totalEur: 300, ownerShareEur: 150 });
    expect(photoSessionForRooms(4)?.ownerShareEur).toBe(150);
    expect(photoSessionForRooms("2")?.ownerShareEur).toBe(100);
    expect(photoOwnerShareEur(1)).toBe(75);
    expect(photoOwnerShareEur(2)).toBe(100);
    expect(photoOwnerShareEur(5)).toBe(150);
  });
  it("rejects invalid room counts instead of guessing a tier", () => {
    for (const bad of [0, -1, 1.5, NaN, null, undefined, "", "abc", true, {}]) {
      expect(photoSessionForRooms(bad)).toBeNull();
      expect(photoOwnerShareEur(bad)).toBeNull();
    }
  });
});
describe("single net definition", () => {
  it("hotel net deducts channels, utilities, management and illustrative 7% tax", () => {
    const r = calculateHotelNetIncome({ gross: 1800, channelFees: 270, utilities: 120 });
    expect(r.preTaxIncome).toBe(1104);
    expect(r.illustrativeTax).toBeCloseTo(77.28);
    expect(r.netIncome).toBeCloseTo(1026.72);
    // Statement income stays pre-tax: RealTrust does not deduct the owner's tax.
    expect(calculateManagedIncome({ gross: 1800, channelFees: 270, utilities: 120 }).ownerIncome).toBe(1104);
  });
  it("classic net deducts 5% costs/vacancy and illustrative 8% tax", () => {
    const r = calculateClassicNetIncome(500);
    expect(r.costs).toBe(25);
    expect(r.illustrativeTax).toBeCloseTo(38);
    expect(r.netIncome).toBeCloseTo(437);
  });
  it("names the definition in Romanian and English", () => {
    expect(netDefinitionText.ro).toContain("impozit ilustrativ 7%");
    expect(netDefinitionText.ro).toContain("costuri/goluri 5%");
    expect(netDefinitionText.en).toContain("illustrative 7% tax");
    expect(netDefinitionText.en).toContain("5% costs/vacancy");
  });
});
