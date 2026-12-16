import { describe, expect, it } from "vitest";
import {
  clampNonNegative,
  clampPct,
  exitProfit,
  monthlyLoanPayment,
  netWealthAfterYears,
  remainingLoanBalance,
} from "./investmentAssumptions";

describe("investmentAssumptions — ipoteze comune, o singură definiție", () => {
  it("procentele introduse se limitează la 0–100, dobânda nu e negativă", () => {
    expect(clampPct(140)).toBe(100);
    expect(clampPct(-5)).toBe(0);
    expect(clampPct(Number.NaN, 70)).toBe(70);
    expect(clampNonNegative(-1)).toBe(0);
  });

  it("rata și soldul creditului pe 25 de ani", () => {
    // 75.000 €, 6,5%/an, 300 de luni
    expect(monthlyLoanPayment(75_000, 6.5)).toBeCloseTo(506.35, 1);
    expect(remainingLoanBalance(75_000, 6.5, 0)).toBeCloseTo(75_000, 0);
    expect(remainingLoanBalance(75_000, 6.5, 300)).toBeCloseTo(0, 0);
    expect(remainingLoanBalance(75_000, 6.5, 120)).toBeGreaterThan(50_000);
    expect(remainingLoanBalance(75_000, 6.5, 120)).toBeLessThan(75_000);
    expect(monthlyLoanPayment(0, 6.5)).toBe(0);
  });

  it("averea netă scade soldul creditului, nu adună valoarea întreagă", () => {
    const input = { price: 100_000, loanPrincipal: 75_000, annualInterestPct: 6.5, annualCashflow: 1_200, years: 10 };
    const wealth = netWealthAfterYears(input);
    const oldFormula = 100_000 * Math.pow(1.04, 10) + 1_200 * 10;
    expect(wealth).toBeLessThan(oldFormula - 50_000);
    // capital propriu la 10 ani + cashflow cumulat
    expect(wealth).toBeCloseTo(100_000 * Math.pow(1.04, 10) - remainingLoanBalance(75_000, 6.5, 120) + 12_000, 0);
  });

  it("profitul la ieșire scade capitalul propriu investit inițial", () => {
    const base = { price: 100_000, loanPrincipal: 75_000, annualInterestPct: 6.5, annualCashflow: 1_200, years: 10 };
    expect(exitProfit({ ...base, initialCashInvested: 27_000 })).toBeCloseTo(netWealthAfterYears(base) - 27_000, 0);
    // fără credit și fără cashflow, profitul e doar aprecierea minus costurile de achiziție
    expect(exitProfit({ price: 100_000, loanPrincipal: 0, annualInterestPct: 0, annualCashflow: 0, years: 10, initialCashInvested: 102_000 }))
      .toBeCloseTo(100_000 * Math.pow(1.04, 10) - 102_000, 0);
  });
});
