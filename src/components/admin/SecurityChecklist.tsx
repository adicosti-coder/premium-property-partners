import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ShieldCheck, ShieldAlert, ShieldQuestion, RefreshCw, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import {
  evaluateSecurityChecks,
  type SecurityCheck,
  type SecurityCheckStatus,
  type SecuritySignals,
} from "@/lib/securityChecks";

/**
 * Verificări reale de securitate (audit Admin 2026-12-18): fiecare stare vine
 * dintr-o interogare live, doar citire. A înlocuit checklist-ul static bifat
 * manual în localStorage, care putea arăta 100% fără ca nimic să fie verificat.
 */
const STATUS_UI: Record<SecurityCheckStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; Icon: typeof CheckCircle2 }> = {
  ok: { label: "În regulă", variant: "default", Icon: CheckCircle2 },
  warn: { label: "De verificat", variant: "secondary", Icon: AlertTriangle },
  fail: { label: "Problemă", variant: "destructive", Icon: XCircle },
  unknown: { label: "Necunoscut", variant: "outline", Icon: ShieldQuestion },
};

type CountResult = { count: number | null; error: unknown };
const toCount = (r: CountResult): number | null => (r.error ? null : (r.count ?? 0));

async function loadSignals(): Promise<SecuritySignals> {
  const since7d = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const since24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const head = { count: "exact" as const, head: true };

  const [mfa, captchaAttempts7d, captchaFailures7d, unacknowledgedEmailFailures, chatbotErrors24h, failingAutomationJobs, failedCronRuns24h] =
    await Promise.all([
      supabase.rpc("has_valid_admin_mfa").then(
        ({ data, error }) => (error ? null : data === true),
        () => null,
      ),
      supabase.from("captcha_logs").select("id", head).gte("created_at", since7d).then(toCount, () => null),
      supabase.from("captcha_logs").select("id", head).gte("created_at", since7d).eq("success", false).then(toCount, () => null),
      supabase.from("admin_email_failures").select("id", head).is("acknowledged_at", null).then(toCount, () => null),
      supabase.from("chatbot_error_events").select("id", head).gte("occurred_at", since24h).then(toCount, () => null),
      supabase.from("automation_jobs").select("id", head).eq("enabled", true).gt("consecutive_failures", 0).then(toCount, () => null),
      supabase.from("cron_run_log").select("id", head).gte("started_at", since24h).eq("status", "failed").then(toCount, () => null),
    ]);

  return {
    mfaValid: mfa,
    captchaAttempts7d,
    captchaFailures7d,
    unacknowledgedEmailFailures,
    chatbotErrors24h,
    failingAutomationJobs,
    failedCronRuns24h,
  };
}

const SecurityChecklist = () => {
  const [checks, setChecks] = useState<SecurityCheck[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const signals = await loadSignals();
      setChecks(evaluateSecurityChecks(signals));
      setCheckedAt(new Date());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const okCount = checks?.filter((c) => c.status === "ok").length ?? 0;
  const problemCount = checks?.filter((c) => c.status === "fail" || c.status === "warn").length ?? 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {problemCount === 0 && checks ? (
              <ShieldCheck className="w-5 h-5 text-green-600" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-600" />
            )}
            Verificări reale de securitate
          </CardTitle>
          <CardDescription>
            Stări citite live din bază, doar citire — nimic bifat manual.
            {checkedAt
              ? ` Ultima verificare: ${checkedAt.toLocaleString("ro-RO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.`
              : ""}
            {checks ? ` ${okCount}/${checks.length} în regulă.` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button variant="outline" onClick={refresh} disabled={isLoading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${isLoading ? "animate-spin" : ""}`} />
            Reverifică acum
          </Button>
          {isLoading && !checks ? (
            <p className="text-sm text-muted-foreground">Se citesc stările live…</p>
          ) : (
            <ul className="space-y-2">
              {(checks ?? []).map((check) => {
                const ui = STATUS_UI[check.status];
                return (
                  <li key={check.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                    <div className="flex items-start gap-2">
                      <ui.Icon className="w-5 h-5 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-medium">{check.label}</p>
                        <p className="text-sm text-muted-foreground">{check.detail}</p>
                      </div>
                    </div>
                    <Badge variant={ui.variant}>{ui.label}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default SecurityChecklist;
