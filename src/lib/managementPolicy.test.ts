import { describe, expect, it } from "vitest";
import { calculateManagedIncome, contractTermsText, MANAGEMENT_POLICY } from "./managementPolicy";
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
  it("uses the approved fallback of 17 active stays", () => expect(MANAGEMENT_POLICY.activeStaysFallback).toBe(17));
});