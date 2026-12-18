/**
 * Verificări reale de securitate pentru panoul Admin (audit Admin 2026-12-18).
 * Înlocuiește checklist-ul static bifat manual în localStorage, care dădea un
 * sentiment fals de securitate: fiecare stare de aici vine dintr-o interogare
 * live, iar o verificare care nu poate fi citită se raportează ca atare.
 */
export type SecurityCheckStatus = "ok" | "warn" | "fail" | "unknown";

export interface SecurityCheck {
  id: string;
  label: string;
  status: SecurityCheckStatus;
  detail: string;
}

export interface SecuritySignals {
  /** has_valid_admin_mfa(): sesiune de verificare admin activă. null = necunoscut. */
  mfaValid: boolean | null;
  /** Încercări captcha înregistrate în ultimele 7 zile. null = necunoscut. */
  captchaAttempts7d: number | null;
  captchaFailures7d: number | null;
  /** E-mailuri admin eșuate, neconfirmate. null = necunoscut. */
  unacknowledgedEmailFailures: number | null;
  /** Erori ale asistentului Andrei în ultimele 24 de ore. null = necunoscut. */
  chatbotErrors24h: number | null;
  /** Joburi de automatizare active cu eșecuri consecutive. null = necunoscut. */
  failingAutomationJobs: number | null;
  /** Rulări cron eșuate în ultimele 24 de ore. null = necunoscut. */
  failedCronRuns24h: number | null;
}

const unknown = (id: string, label: string): SecurityCheck => ({
  id,
  label,
  status: "unknown",
  detail: "Nu am putut citi starea acum — nu o presupun bună.",
});

export function evaluateSecurityChecks(s: SecuritySignals): SecurityCheck[] {
  const checks: SecurityCheck[] = [];

  if (s.mfaValid === null) checks.push(unknown("mfa", "Sesiune de verificare admin (MFA)"));
  else
    checks.push({
      id: "mfa",
      label: "Sesiune de verificare admin (MFA)",
      status: s.mfaValid ? "ok" : "fail",
      detail: s.mfaValid
        ? "Codul de verificare e activ; datele proprietarilor sunt accesibile doar cu el."
        : "Nicio sesiune de verificare activă — datele protejate rămân blocate în bază.",
    });

  if (s.captchaAttempts7d === null) checks.push(unknown("captcha", "Jurnal captcha (7 zile)"));
  else
    checks.push({
      id: "captcha",
      label: "Jurnal captcha (7 zile)",
      status: s.captchaAttempts7d > 0 ? "ok" : "warn",
      detail:
        s.captchaAttempts7d > 0
          ? `${s.captchaAttempts7d} încercări înregistrate, ${s.captchaFailures7d ?? 0} respinse — jurnalul e viu.`
          : "Nicio încercare înregistrată în 7 zile: ori nu a fost trafic pe formulare, ori jurnalul nu mai scrie.",
    });

  if (s.unacknowledgedEmailFailures === null)
    checks.push(unknown("email-failures", "E-mailuri admin eșuate, neconfirmate"));
  else
    checks.push({
      id: "email-failures",
      label: "E-mailuri admin eșuate, neconfirmate",
      status: s.unacknowledgedEmailFailures === 0 ? "ok" : "warn",
      detail:
        s.unacknowledgedEmailFailures === 0
          ? "Niciun e-mail eșuat în așteptare."
          : `${s.unacknowledgedEmailFailures} e-mailuri eșuate neconfirmate — verifică panoul de e-mailuri.`,
    });

  if (s.chatbotErrors24h === null) checks.push(unknown("chatbot-errors", "Erori asistent Andrei (24h)"));
  else
    checks.push({
      id: "chatbot-errors",
      label: "Erori asistent Andrei (24h)",
      status: s.chatbotErrors24h === 0 ? "ok" : "warn",
      detail:
        s.chatbotErrors24h === 0
          ? "Nicio eroare în ultimele 24 de ore."
          : `${s.chatbotErrors24h} erori în ultimele 24 de ore.`,
    });

  if (s.failingAutomationJobs === null) checks.push(unknown("automation", "Joburi de automatizare în eșec"));
  else
    checks.push({
      id: "automation",
      label: "Joburi de automatizare în eșec",
      status: s.failingAutomationJobs === 0 ? "ok" : "warn",
      detail:
        s.failingAutomationJobs === 0
          ? "Niciun job activ cu eșecuri consecutive."
          : `${s.failingAutomationJobs} joburi active cu eșecuri consecutive.`,
    });

  if (s.failedCronRuns24h === null) checks.push(unknown("cron", "Rulări cron eșuate (24h)"));
  else
    checks.push({
      id: "cron",
      label: "Rulări cron eșuate (24h)",
      status: s.failedCronRuns24h === 0 ? "ok" : "warn",
      detail:
        s.failedCronRuns24h === 0
          ? "Nicio rulare eșuată în ultimele 24 de ore."
          : `${s.failedCronRuns24h} rulări eșuate în ultimele 24 de ore.`,
    });

  return checks;
}
