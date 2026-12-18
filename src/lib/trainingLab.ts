// Un singur Training Lab pentru Andrei (Adrian, 18 dec 2026): simulare,
// scenarii de drill ca teste de regresie, lecții doar propuse spre aprobare.
export const TRAINING_LAB_TABS = ["scoreboard", "simulare", "regresie", "lessons", "history"] as const;

export interface RegressionResult { passed?: boolean | null; error?: string | null }

export function regressionSummary(results: RegressionResult[]) {
  const total = results.length;
  const passed = results.filter((r) => r.passed === true && !r.error).length;
  return {
    total,
    passed,
    failed: total - passed,
    passRate: total ? Math.round((passed / total) * 1000) / 10 : 0,
  };
}

// Nicio lecție din training nu devine activă fără aprobarea lui Adrian.
export const LESSON_PROPOSAL_STATE = {
  is_active: false,
  auto_applied: false,
  awaiting_approval: true,
  applied_at: null,
} as const;
