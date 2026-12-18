import { describe, expect, it } from "vitest";
import { LESSON_PROPOSAL_STATE, TRAINING_LAB_TABS, regressionSummary } from "./trainingLab";

describe("trainingLab", () => {
  it("un singur laborator: simulare, regresie și lecții în același loc", () => {
    expect([...TRAINING_LAB_TABS]).toEqual(["scoreboard", "simulare", "regresie", "lessons", "history"]);
    expect(new Set(TRAINING_LAB_TABS).size).toBe(TRAINING_LAB_TABS.length);
  });

  it("scenariile de drill sunt teste de regresie cu sumar trecute/eșuate", () => {
    expect(regressionSummary([{ passed: true }, { passed: false }, { passed: true }, { error: "x" }]))
      .toEqual({ total: 4, passed: 2, failed: 2, passRate: 50 });
    expect(regressionSummary([])).toEqual({ total: 0, passed: 0, failed: 0, passRate: 0 });
  });

  it("lecțiile din training doar așteaptă aprobarea, niciodată auto-aplicate", () => {
    expect(LESSON_PROPOSAL_STATE).toEqual({
      is_active: false, auto_applied: false, awaiting_approval: true, applied_at: null,
    });
  });
});
