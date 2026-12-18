import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gardă contra reapariției componentelor moarte de calculator
 * (Adrian, 18 dec 2026): căile vii sunt UnifiedCalculator,
 * InvestmentYieldCalculator, InvestmentEngineV34, InlineCalculatorPopup,
 * StayCalculator și OwnerRoiEstimator, toate pe plafonul 9,4% și
 * definiția unică pentru „net”. Componentele șterse nu erau importate
 * nicăieri și rămâneau căi ocolitoare posibile.
 */
const DEAD = [
  "src/components/AdvancedRentalCalculator.tsx",
  "src/components/InvestmentQuickCalculator.tsx",
  "src/components/ProfitCalculator.tsx",
  "src/components/PropertyInvestmentCalculator.tsx",
  "src/components/ROICalculatorWidget.tsx",
  "src/components/ROICalculatorWidget.test.tsx",
  "src/components/RentalIncomeCalculator.tsx",
  "src/components/YieldReportDialog.tsx",
  "src/components/YieldTransparencyNote.tsx",
  "src/lib/rentalSimulation.ts",
  "src/lib/advancedRentalCalculator.test.ts",
  "src/lib/profitCalculator.test.ts",
];

describe("dead calculator components stay deleted", () => {
  it.each(DEAD)("%s does not exist", (file) => {
    expect(existsSync(resolve(process.cwd(), file))).toBe(false);
  });
});
