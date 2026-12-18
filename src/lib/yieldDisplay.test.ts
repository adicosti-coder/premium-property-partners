import { describe, expect, it } from "vitest";
import {
  annualRevenueText,
  calculateInvestmentRoi,
  formatStoredRoi,
  formatYieldPct,
  parseEstimatedRevenue,
  parsePercentValue,
  yieldCapNote,
} from "./yieldDisplay";

describe("parseEstimatedRevenue — intervalul nu se concatenează niciodată", () => {
  it("cazul din audit: „821–1125 €/lună” e interval, nu 8.211.125", () => {
    expect(parseEstimatedRevenue("821–1125 €/lună")).toEqual({ low: 821, high: 1125, mid: 973 });
  });
  it("acceptă cratimă, valoare unică și mii cu punct", () => {
    expect(parseEstimatedRevenue("800-1200 €/lună")).toEqual({ low: 800, high: 1200, mid: 1000 });
    expect(parseEstimatedRevenue("950 €/lună")).toEqual({ low: 950, high: 950, mid: 950 });
    expect(parseEstimatedRevenue("1.050–1.250 €/lună")).toEqual({ low: 1050, high: 1250, mid: 1150 });
  });
  it("valori invalide sau absurde devin null, ca afișarea să se ascundă", () => {
    expect(parseEstimatedRevenue(null)).toBeNull();
    expect(parseEstimatedRevenue("")).toBeNull();
    expect(parseEstimatedRevenue("la cerere")).toBeNull();
    expect(parseEstimatedRevenue("8211125 €/lună")).toBeNull();
    expect(parseEstimatedRevenue("100 200 300")).toBeNull();
  });
  it("profitul anual e interval anualizat, nu prima cifră × 12", () => {
    expect(annualRevenueText("821–1125 €/lună")).toBe("€9.852–13.500");
    expect(annualRevenueText("950 €/lună")).toBe("€11.400");
    expect(annualRevenueText("la cerere")).toBeNull();
  });
});

describe("formatYieldPct — formatter unic, plafon 9,4% pe toate suprafețele publice", () => {
  it("plafonat implicit peste 9,4%, în română și engleză", () => {
    expect(formatYieldPct(10, "ro", { decimals: 2 })).toBe("până la 9,4%");
    expect(formatYieldPct(11.85, "ro", { decimals: 2 })).toBe("până la 9,4%");
    expect(formatYieldPct(11.1, "en")).toBe("up to 9.4%");
    expect(formatYieldPct(19.7, "ro")).toBe("până la 9,4%");
    expect(formatYieldPct(9.4, "ro")).toBe("9,4%");
    expect(formatYieldPct(8.8, "ro", { decimals: 2 })).toBe("8,80%");
  });
  it("cap: false doar pentru valori interne stocate, niciodată afișate", () => {
    expect(formatYieldPct(19.7, "ro", { cap: false })).toBe("19,7%");
  });
  it("excepția de catalog: exact 11,0% rămâne exact doar cu opt-in", () => {
    expect(formatYieldPct(11.0, "ro", { catalogueException: true })).toBe("11,0%");
    expect(formatYieldPct(11.0, "ro")).toBe("până la 9,4%");
    expect(formatYieldPct(11.2, "ro", { catalogueException: true })).toBe("până la 9,4%");
    expect(formatYieldPct(19.7, "ro", { catalogueException: true })).toBe("până la 9,4%");
  });
  it("cu cap: true, peste 9,4% se arată plafonat; la 9,4% sau sub, exact", () => {
    expect(formatYieldPct(12.4, "ro", { cap: true })).toBe("până la 9,4%");
    expect(formatYieldPct(12.4, "en", { cap: true })).toBe("up to 9.4%");
    expect(formatYieldPct(9.4, "ro", { cap: true })).toBe("9,4%");
    expect(formatYieldPct(8.8, "ro", { cap: true })).toBe("8,8%");
  });
  it("valori invalide devin null", () => {
    expect(formatYieldPct(null)).toBeNull();
    expect(formatYieldPct(Number.NaN)).toBeNull();
    expect(formatYieldPct(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("parsePercentValue / formatStoredRoi — fără dublu %%", () => {
  it("parsează formatele stocate în DB", () => {
    expect(parsePercentValue("19.7%")).toBe(19.7);
    expect(parsePercentValue("19,7%")).toBe(19.7);
    expect(parsePercentValue("11%")).toBe(11);
    expect(parsePercentValue("8.5")).toBe(8.5);
    expect(parsePercentValue("abc")).toBeNull();
    expect(parsePercentValue(null)).toBeNull();
  });
  it("afișează un singur %, plafonat peste 9,4%, cu excepția de catalog numită", () => {
    expect(formatStoredRoi("19.7%")).toBe("până la 9,4%");
    expect(formatStoredRoi("11.0%")).toBe("până la 9,4%");
    expect(formatStoredRoi("11.0%", "ro", { catalogueException: true })).toBe("11,0%");
    expect(formatStoredRoi("19.7%", "en")).toBe("up to 9.4%");
    expect(formatStoredRoi("8.5%")).toBe("8,5%");
    expect(formatStoredRoi(null)).toBeNull();
  });
});

describe("calculateInvestmentRoi — politica partajată, nu brut × 0,73", () => {
  it("ocupare 70%, canale 15%, utilități 120 €, Standard 20% din încasări nete, impozit ilustrativ 7%", () => {
    const r = calculateInvestmentRoi({ nightlyRate: 50, capital: 100_000 })!;
    // brut lunar 50×30×0,70 = 1.050; canale 157,5; bază comision 892,5; comision 178,5;
    // venit proprietar 1.050−157,5−120−178,5 = 594; după impozit 7% = 552,42
    expect(r.monthlyGross).toBeCloseTo(1050, 6);
    expect(r.monthlyNet).toBeCloseTo(552.42, 2);
    expect(r.roiPct).toBeCloseTo(6.629, 2);
    expect(r.roiText).toBe("6,6%");
    expect(r.revenueText).toBe("552–1050 €/lună");
  });
  it("vechea formulă (75%, brut × 0,73) dădea mai mult pentru același caz", () => {
    const oldRoi = ((50 * 30 * 0.75 * 12 * 0.73) / 100_000) * 100;
    const r = calculateInvestmentRoi({ nightlyRate: 50, capital: 100_000 })!;
    expect(r.roiPct).toBeLessThan(oldRoi);
  });
  it("cazul maxim stocat, recalculat de migrația 20261218220000: 19,7% → 13,3%", () => {
    const r = calculateInvestmentRoi({ nightlyRate: 50, capital: 49_999 })!;
    expect(r.roiText).toBe("13,3%");
    expect(r.revenueText).toBe("552–1050 €/lună");
    // Afișarea publică a valorii recalculate rămâne plafonată la 9,4%.
    expect(formatStoredRoi(r.roiText, "ro")).toBe("până la 9,4%");
  });
  it("date lipsă sau invalide → null", () => {
    expect(calculateInvestmentRoi({ nightlyRate: null, capital: 100_000 })).toBeNull();
    expect(calculateInvestmentRoi({ nightlyRate: 50, capital: 0 })).toBeNull();
  });
});

describe("yieldCapNote — nota explicativă a plafonului, forma lui Adrian", () => {
  it("varianta standard, sub calculatoare și pe /investitii", () => {
    expect(yieldCapNote("standard", "ro")).toContain("Notă metodologică privind plafonul de 9,4%");
    expect(yieldCapNote("standard", "ro")).toContain("promisiune unitară și realistă");
    expect(yieldCapNote("standard", "ro")).toContain("prag de prudență");
    expect(yieldCapNote("standard", "en")).toContain("Methodological note on the 9.4% cap");
    expect(yieldCapNote("standard", "en")).toContain("prudence threshold");
  });
  it("varianta scurtă, pe carduri", () => {
    expect(yieldCapNote("short", "ro")).toBe(
      "Randament net anualizat plafonat conservator la 9,4% pentru comparabilitate uniformă; scenariile brute sau cele care includ aprecierea capitalului / efectul de levier pot depăși acest prag.",
    );
    expect(yieldCapNote("short", "en")).toContain("conservatively capped at 9.4%");
  });
  it("implicit standard în română, cu virgulă zecimală", () => {
    expect(yieldCapNote()).toBe(yieldCapNote("standard", "ro"));
    expect(yieldCapNote("standard", "ro")).not.toContain("9.4%");
    expect(yieldCapNote("short", "ro")).not.toContain("9.4%");
  });
});
