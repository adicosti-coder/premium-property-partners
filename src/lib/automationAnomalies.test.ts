import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  automationAnomalyTitle,
  isOpenAutomationAnomaly,
  openAutomationAnomalies,
  shouldAutoAcknowledgeAutomationAnomaly,
  type AutomationAnomalyLike,
} from "../../supabase/functions/_shared/automationAnomalies";

/**
 * Regresie 25 decembrie 2026: contorul „Probleme automatizări” din Astăzi
 * număra toate anomaliile neconfirmate (7), dar lista din panoul de
 * sănătate filtra doar metricile cu `consecutive_failures` (1 din 7), deci
 * celelalte 6 nu puteau fi confirmate din interfață deloc. Bara KPI număra
 * după `resolved_at`, coloană care nu e a anomaliilor. Definiția e acum
 * una singură, iar anomalia rezolvată în fapt se auto-confirmă pe dovadă.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

const anomaly = (over: Partial<AutomationAnomalyLike>): AutomationAnomalyLike => ({
  id: "a1",
  metric: "job.consecutive_failures:lead.auto_classify_agency",
  severity: "critical",
  observed: 3,
  context: { job_key: "lead.auto_classify_agency" },
  acknowledged_at: null,
  created_at: "2026-12-22T05:15:00.000Z",
  ...over,
});

describe("definiția unică a anomaliei deschise", () => {
  it("deschis = neconfirmat, indiferent de tip", () => {
    const rows = [
      anomaly({}),
      anomaly({ id: "a2", metric: "make.webhook_gone" }),
      anomaly({ id: "a3", metric: null, message: "Job auto-dezactivat", job_key: "x" }),
      anomaly({ id: "a4", metric: "system.note", severity: "info" }),
      anomaly({ id: "a5", acknowledged_at: "2026-12-25T13:56:00.000Z" }),
    ];
    expect(openAutomationAnomalies(rows).map((r) => r.id)).toEqual(["a1", "a2", "a3", "a4"]);
    expect(isOpenAutomationAnomaly(rows[4])).toBe(false);
  });

  it("titlu lizibil pentru fiecare tip, nu doar eșecuri repetate", () => {
    expect(automationAnomalyTitle(anomaly({}))).toContain("lead.auto_classify_agency");
    expect(automationAnomalyTitle(anomaly({ metric: "make.webhook_gone" }))).toContain("Make");
    expect(
      automationAnomalyTitle(anomaly({ metric: null, message: "Job auto-dezactivat după 5 eșuări" })),
    ).toContain("auto-dezactivat");
    expect(automationAnomalyTitle(anomaly({ metric: "system.note", severity: "info" }))).toBe(
      "Notă de sistem",
    );
  });

  it("contorul, lista și bara KPI folosesc aceeași definiție, fără filtru pe metrică", () => {
    const today = read("src/lib/adminTodayWork.ts");
    expect(today).toContain("openAutomationAnomalies(anomalies).length");
    const panel = read("src/components/admin/AutomationHealthPanel.tsx");
    expect(panel).not.toContain('.like("metric"');
    expect(panel).toContain("loadOpenAnomalies");
    expect(panel).toContain("Probleme automatizări deschise ({alerts.length})");
    expect(panel).toContain("Am văzut");
    const kpi = read("src/components/admin/AdminUnifiedKpiBar.tsx");
    expect(kpi).not.toContain("resolved_at");
    expect(kpi).toContain('.is("acknowledged_at", null)');
  });
});

describe("auto-confirmare doar pe dovadă de revenire", () => {
  const recoveredJob = {
    jobEnabled: true,
    jobLastStatus: "success",
    jobLastRunAt: "2026-12-25T13:40:00.000Z",
    jobConsecutiveFailures: 0,
  };

  it("jobul a reușit după anomalie → se confirmă singură", () => {
    expect(shouldAutoAcknowledgeAutomationAnomaly(anomaly({}), recoveredJob)).toBe(true);
    expect(
      shouldAutoAcknowledgeAutomationAnomaly(
        anomaly({ metric: null, message: "Job auto-dezactivat", job_key: "lead.auto_classify_agency", details: { action: "auto_disable" } }),
        recoveredJob,
      ),
    ).toBe(true);
  });

  it("fără dovadă după anomalie nu se închide nimic", () => {
    expect(shouldAutoAcknowledgeAutomationAnomaly(anomaly({}), {})).toBe(false);
    expect(
      shouldAutoAcknowledgeAutomationAnomaly(anomaly({}), {
        ...recoveredJob,
        jobLastRunAt: "2026-12-22T05:00:00.000Z",
      }),
    ).toBe(false);
    expect(
      shouldAutoAcknowledgeAutomationAnomaly(anomaly({}), {
        ...recoveredJob,
        jobConsecutiveFailures: 2,
      }),
    ).toBe(false);
    expect(
      shouldAutoAcknowledgeAutomationAnomaly(anomaly({}), {
        ...recoveredJob,
        jobEnabled: false,
      }),
    ).toBe(false);
  });

  it("cron reușit și Make livrat din nou, doar după anomalie", () => {
    const cron = anomaly({ metric: "cron.consecutive_failures:wa.owner_outreach_queue_drain" });
    expect(
      shouldAutoAcknowledgeAutomationAnomaly(cron, {
        latestCronStatus: "success",
        latestCronRunAt: "2026-12-25T13:40:00.000Z",
      }),
    ).toBe(true);
    expect(
      shouldAutoAcknowledgeAutomationAnomaly(cron, {
        latestCronStatus: "failed",
        latestCronRunAt: "2026-12-25T13:40:00.000Z",
      }),
    ).toBe(false);
    const make = anomaly({ metric: "make.webhook_gone" });
    expect(
      shouldAutoAcknowledgeAutomationAnomaly(make, {
        makeLastDeliveredAt: "2026-12-23T10:00:00.000Z",
      }),
    ).toBe(true);
    expect(shouldAutoAcknowledgeAutomationAnomaly(make, {})).toBe(false);
  });

  it("notificatorul auto-confirmă înainte de email și nu scrie la dry-run", () => {
    const notifier = read("supabase/functions/automation-anomaly-notifier/index.ts");
    expect(notifier).toContain("shouldAutoAcknowledgeAutomationAnomaly(anomaly, evidence)");
    expect(notifier.indexOf("STEP -1")).toBeLessThan(notifier.indexOf("STEP 0:"));
    expect(notifier).toContain("if (!dryRun)");
    expect(notifier).toContain('.is("acknowledged_at", null)');
  });
});
