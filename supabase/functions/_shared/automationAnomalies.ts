// Definiția unică a unei anomalii de automatizare deschise.
//
// Contorul „Probleme automatizări” din Astăzi, insigna KPI și lista din
// panoul de sănătate trebuie să numere/arate exact aceleași rânduri:
// toate anomaliile cu `acknowledged_at` gol, indiferent de tipul lor
// (eșecuri repetate, webhook Make, dezactivare automată, alerte WhatsApp,
// note informative). Înainte, lista filtra doar metricile cu
// `consecutive_failures`, deci contorul arăta 7, lista 1, iar celelalte 6
// nu puteau fi confirmate din interfață deloc (25 decembrie 2026).

export interface AutomationAnomalyLike {
  id: string;
  metric?: string | null;
  severity?: string | null;
  observed?: number | null;
  context?: Record<string, unknown> | null;
  message?: string | null;
  job_key?: string | null;
  details?: Record<string, unknown> | null;
  acknowledged_at?: string | null;
  created_at: string;
}

/** O anomalie e deschisă cât timp nu a fost confirmată („Am văzut”). */
export function isOpenAutomationAnomaly(
  anomaly: Pick<AutomationAnomalyLike, "acknowledged_at">,
): boolean {
  return !anomaly.acknowledged_at;
}

export function openAutomationAnomalies<T extends Pick<AutomationAnomalyLike, "acknowledged_at">>(
  rows: readonly T[],
): T[] {
  return rows.filter(isOpenAutomationAnomaly);
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const asText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** Jobul la care se referă anomalia, din coloană, context sau metrică. */
export function automationAnomalyJobKey(anomaly: AutomationAnomalyLike): string | null {
  const context = asRecord(anomaly.context);
  const direct = asText(anomaly.job_key) ?? asText(context.job_key) ?? asText(context.job_name);
  if (direct) return direct;
  const metric = anomaly.metric ?? "";
  const match = metric.match(/^(?:job|cron)\.consecutive_failures:(.+)$/);
  return match ? match[1] : null;
}

/** Titlu lizibil în română pentru orice tip de anomalie. */
export function automationAnomalyTitle(anomaly: AutomationAnomalyLike): string {
  const message = asText(anomaly.message);
  if (message) return message;
  const metric = anomaly.metric ?? "";
  const jobKey = automationAnomalyJobKey(anomaly);
  if (metric === "make.webhook_gone") return "Webhook-ul Make nu mai răspunde";
  if (/^(?:job|cron)\.consecutive_failures:/.test(metric)) {
    return jobKey ? `Eșecuri repetate: ${jobKey}` : "Eșecuri repetate";
  }
  if (metric.startsWith("wa.decision.window_under_4h")) {
    return "Fereastra WhatsApp expiră în sub 4 ore";
  }
  if (metric.startsWith("wa.decision.refusal_without_dnc")) {
    return "Refuz WhatsApp fără do-not-contact";
  }
  if (metric.startsWith("wa.decision.")) return "Alertă conversație proprietar";
  if (anomaly.severity === "info") return "Notă de sistem";
  return metric || (jobKey ? `Anomalie: ${jobKey}` : "Anomalie de automatizare");
}

/** Detaliul util de sub titlu, dacă rândul îl poartă. */
export function automationAnomalyDetail(anomaly: AutomationAnomalyLike): string | null {
  const context = asRecord(anomaly.context);
  const details = asRecord(anomaly.details);
  return (
    asText(context.last_error) ??
    asText(context.detail) ??
    asText(context.reason) ??
    asText(details.last_error) ??
    asText(details.detail) ??
    null
  );
}

export function automationAnomalySeverityLabel(severity: string | null | undefined): string {
  if (severity === "critical") return "critică";
  if (severity === "warning") return "atenție";
  return "informativă";
}

export interface AutomationRecoveryEvidence {
  /** Jobul e din nou activ (relevant după dezactivare automată). */
  jobEnabled?: boolean | null;
  /** Ultimul status al jobului (`automation_jobs.last_status`). */
  jobLastStatus?: string | null;
  /** Ultima rulare a jobului (`automation_jobs.last_run_at`). */
  jobLastRunAt?: string | null;
  /** Eșecuri consecutive curente ale jobului. */
  jobConsecutiveFailures?: number | null;
  /** Statusul ultimei rulări cron (`cron_run_log.status`). */
  latestCronStatus?: string | null;
  /** Momentul ultimei rulări cron. */
  latestCronRunAt?: string | null;
  /** Ultima livrare Make reușită (`make_relay_dlq.delivered_at`). */
  makeLastDeliveredAt?: string | null;
}

const after = (moment: string | null | undefined, anomaly: AutomationAnomalyLike): boolean => {
  if (!moment) return false;
  const at = Date.parse(moment);
  const created = Date.parse(anomaly.created_at);
  return Number.isFinite(at) && Number.isFinite(created) && at > created;
};

/**
 * Auto-confirmare doar pe dovadă de revenire DUPĂ anomalie: jobul a rulat
 * cu succes (și nu mai are eșecuri consecutive), cronul a reușit, sau Make
 * a livrat din nou. Fără dovadă, anomalia rămâne deschisă pentru „Am văzut”
 * manual — nu se închide nimic pe presupuneri.
 */
export function shouldAutoAcknowledgeAutomationAnomaly(
  anomaly: AutomationAnomalyLike,
  evidence: AutomationRecoveryEvidence,
): boolean {
  if (!isOpenAutomationAnomaly(anomaly)) return false;
  const metric = anomaly.metric ?? "";
  const details = asRecord(anomaly.details);

  if (metric === "make.webhook_gone") {
    return after(evidence.makeLastDeliveredAt, anomaly);
  }
  if (metric.startsWith("cron.consecutive_failures:")) {
    return evidence.latestCronStatus === "success" && after(evidence.latestCronRunAt, anomaly);
  }
  const jobAnomaly =
    metric.startsWith("job.consecutive_failures:") ||
    details.action === "auto_disable" ||
    (automationAnomalyJobKey(anomaly) !== null && asText(anomaly.message) !== null);
  if (!jobAnomaly) return false;
  return (
    evidence.jobEnabled === true &&
    evidence.jobLastStatus === "success" &&
    (evidence.jobConsecutiveFailures ?? 0) === 0 &&
    after(evidence.jobLastRunAt, anomaly)
  );
}
