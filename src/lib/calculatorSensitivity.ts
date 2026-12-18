/**
 * Scenarii de sensibilitate pentru calculatorul de randament (aprobat 13 dec 2026):
 * aceeași formulă și aceleași ipoteze ca estimarea principală; se schimbă doar ocuparea
 * sau comisionul. Sunt prezentare, nu o nouă estimare și nu o promisiune de venit.
 */
import { MANAGEMENT_POLICY } from "./managementPolicy";
import { annualNetYieldPct, YIELD_RANGE } from "./calculatorValuation";
import { scenarioOwnerIncome, type ScenarioBreakdown, type UnifiedResult } from "./unifiedCalculator";

export const SENSITIVITY_OCCUPANCIES = [0.55, 0.7, 0.85] as const;
export const SENSITIVITY_PACKAGES = [
  { key: "starter", ro: "Starter", en: "Starter", rate: 0.15 },
  { key: "essential", ro: "Esențial", en: "Essential", rate: 0.18 },
  { key: "standard", ro: "Standard", en: "Standard", rate: 0.2 },
  { key: "premium", ro: "Premium", en: "Premium", rate: 0.25 },
] as const;

export const SENSITIVITY_LABEL = {
  ro: "Scenarii estimative, fără garanție de venit",
  en: "Indicative scenarios, no income guarantee",
} as const;

export interface OccupancyScenario { occupancy: number; netMonthly: number; yieldPct: number | null; current: boolean }
export interface PackageScenario { key: string; ro: string; en: string; rate: number; netMonthly: number; yieldPct: number | null }
export interface SensitivityScenarios { occupancy: OccupancyScenario[]; packages: PackageScenario[]; aboveHistoricRange: boolean }

const same = (a: number, b: number) => Math.abs(a - b) < 0.0005;

export function buildSensitivityScenarios(base: UnifiedResult, current: ScenarioBreakdown, saleValue: number | null): SensitivityScenarios {
  const sale = saleValue && saleValue > 0 ? saleValue : 0;
  const levels: number[] = [...SENSITIVITY_OCCUPANCIES];
  if (!levels.some((o) => same(o, current.occupancy))) levels.push(current.occupancy);
  levels.sort((a, b) => a - b);

  const occupancy = levels.map((o) => {
    const isCurrent = same(o, current.occupancy);
    // Rândul vizitatorului preia exact cifra afișată în rezultatul principal.
    const netMonthly = isCurrent ? current.netMid : same(o, base.occupancy) && current.nightlyRate === base.nightlyRate ? base.netMid : Math.round((
      Math.round(scenarioOwnerIncome(base, current.nightlyRate, o, MANAGEMENT_POLICY.commissionMax)) +
      Math.round(scenarioOwnerIncome(base, current.nightlyRate, o, MANAGEMENT_POLICY.commissionMin))
    ) / 2);
    return { occupancy: o, netMonthly, yieldPct: annualNetYieldPct(netMonthly, sale), current: isCurrent };
  });

  const packages = SENSITIVITY_PACKAGES.map((p) => {
    // Capetele intervalului afișat: Starter = maximul, Premium = minimul rezultatului principal.
    const netMonthly = p.rate === MANAGEMENT_POLICY.commissionMin ? current.netMax
      : p.rate === MANAGEMENT_POLICY.commissionMax ? current.netMin
      : Math.round(scenarioOwnerIncome(base, current.nightlyRate, current.occupancy, p.rate));
    return { ...p, netMonthly, yieldPct: annualNetYieldPct(netMonthly, sale) };
  });

  const aboveHistoricRange = [...occupancy, ...packages].some((r) => r.yieldPct !== null && r.yieldPct > YIELD_RANGE.max);
  return { occupancy, packages, aboveHistoricRange };
}

export const sensitivityPct = (v: number, language: "ro" | "en") => (language === "ro" ? String(v).replace(".", ",") : String(v));

/**
 * Afișarea randamentului în scenarii (decizie 13 dec 2026): peste 9,4% se arată plafonat,
 * „până la 9,4%” / “up to 9.4%”; calculul și venitul lunar rămân neschimbate.
 */
export function sensitivityYieldText(v: number | null, language: "ro" | "en"): string | null {
  if (v === null || !Number.isFinite(v)) return null;
  if (v > YIELD_RANGE.max) return language === "ro" ? `până la ${sensitivityPct(YIELD_RANGE.max, "ro")}%` : `up to ${YIELD_RANGE.max}%`;
  return `${sensitivityPct(v, language)}%`;
}
