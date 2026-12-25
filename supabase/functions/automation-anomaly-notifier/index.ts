// Automation Anomaly Notifier
// Trimite email admin pentru anomaliile noi (notified=false) din ultimele 24h
// și le marchează ca notificate. Suportă dry-run.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { leadingFailures, shouldAlert, postAlertWebhook } from "../_shared/consecutiveFailures.ts";
import { logWaDecision } from "../_shared/waDecisionLog.ts";
import { isClearRefusal } from "../_shared/waAutoReply.ts";
import { phoneVariants } from "../_shared/waPhone.ts";
import {
  automationAnomalyJobKey,
  shouldAutoAcknowledgeAutomationAnomaly,
  type AutomationAnomalyLike,
  type AutomationRecoveryEvidence,
} from "../_shared/automationAnomalies.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const gate = await requireInternalOrAdmin(req, corsHeaders);
  if (gate) return gate;

  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const dryRun = body?.dry_run === true;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const since = new Date(Date.now() - 24 * 3600_000).toISOString();

  // ============= STEP -1: auto-confirmare pe dovadă de revenire =============
  // O anomalie rezolvată în fapt (jobul a rulat din nou cu succes după ea,
  // cronul a reușit, Make a livrat din nou) se confirmă singură, ca să nu
  // rămână deschisă în contorul din Astăzi până o vede Adrian. Fără dovadă
  // după momentul anomaliei nu se închide nimic. La dry-run nu scriem.
  let autoAcknowledged = 0;
  if (!dryRun) {
    try {
      const { data: openRows } = await supabase
        .from("automation_anomalies")
        .select("*")
        .is("acknowledged_at", null)
        .order("created_at", { ascending: true })
        .limit(200);
      const open = (openRows ?? []) as AutomationAnomalyLike[];
      if (open.length > 0) {
        const { data: jobRows } = await supabase
          .from("automation_jobs")
          .select("job_key, enabled, last_run_at, last_status, consecutive_failures");
        const jobsByKey = new Map((jobRows ?? []).map((j: any) => [j.job_key, j]));
        const { data: lastDelivered } = await supabase
          .from("make_relay_dlq")
          .select("delivered_at")
          .eq("status", "delivered")
          .not("delivered_at", "is", null)
          .order("delivered_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const cronLatest = new Map<string, { status: string; started_at: string }>();
        for (const anomaly of open) {
          const metric = anomaly.metric ?? "";
          if (metric.startsWith("cron.consecutive_failures:")) {
            const name = metric.slice("cron.consecutive_failures:".length);
            if (!cronLatest.has(name)) {
              const { data: latest } = await supabase
                .from("cron_run_log")
                .select("status, started_at")
                .eq("job_name", name)
                .order("started_at", { ascending: false })
                .limit(1)
                .maybeSingle();
              if (latest) cronLatest.set(name, latest);
            }
          }
          const jobKey = automationAnomalyJobKey(anomaly);
          const job = jobKey ? jobsByKey.get(jobKey) : undefined;
          const cron = metric.startsWith("cron.consecutive_failures:")
            ? cronLatest.get(metric.slice("cron.consecutive_failures:".length))
            : undefined;
          const evidence: AutomationRecoveryEvidence = {
            jobEnabled: job?.enabled ?? null,
            jobLastStatus: job?.last_status ?? null,
            jobLastRunAt: job?.last_run_at ?? null,
            jobConsecutiveFailures: job?.consecutive_failures ?? null,
            latestCronStatus: cron?.status ?? null,
            latestCronRunAt: cron?.started_at ?? null,
            makeLastDeliveredAt: lastDelivered?.delivered_at ?? null,
          };
          if (!shouldAutoAcknowledgeAutomationAnomaly(anomaly, evidence)) continue;
          const { error: ackError } = await supabase
            .from("automation_anomalies")
            .update({ acknowledged_at: new Date().toISOString() })
            .eq("id", anomaly.id)
            .is("acknowledged_at", null);
          if (!ackError) autoAcknowledged += 1;
        }
      }
    } catch (e) {
      console.error("[anomaly-notifier] auto-acknowledge error:", e);
    }
  }

  // ============= STEP 0: detect "consecutive failures" anomalies per job_key =============
  // Pentru fiecare job activ, dacă ultimele N≥3 rulări sunt toate `failed` consecutiv,
  // emite o anomalie `job.consecutive_failures:<job_key>` (idempotent: dacă există deja
  // o anomalie cu același metric în ultimele 24h și încă neacknowledged, NU dublăm).
  try {
    const { data: jobs } = await supabase
      .from("automation_jobs")
      .select("job_key, enabled")
      .eq("enabled", true);

    for (const job of jobs ?? []) {
      const { data: runs } = await supabase
        .from("automation_runs")
        .select("status, started_at, error")
        .eq("job_key", job.job_key)
        .order("started_at", { ascending: false })
        .limit(5);

      const last3 = (runs ?? []).slice(0, 3);
      if (last3.length < 3) continue;
      if (!last3.every((r) => r.status === "failed")) continue;

      const metric = `job.consecutive_failures:${job.job_key}`;
      // Idempotency: skip dacă există anomalie recentă neacknowledged
      const { data: existing } = await supabase
        .from("automation_anomalies")
        .select("id")
        .eq("metric", metric)
        .is("acknowledged_at", null)
        .gte("created_at", since)
        .limit(1);
      if (existing && existing.length > 0) continue;

      await supabase.from("automation_anomalies").insert({
        metric,
        observed: last3.length,
        baseline: 0,
        delta_pct: null,
        severity: "critical",
        notified: false,
        context: {
          job_key: job.job_key,
          consecutive_failed: last3.length,
          last_error: last3[0]?.error ?? null,
          last_failed_at: last3[0]?.started_at ?? null,
        },
      });
    }
  } catch (e) {
    console.error("[anomaly-notifier] consecutive-failure detector error:", e);
  }

  // ============= STEP 0b: same rule for pg_cron jobs logged in cron_run_log =============
  try {
    const { data: recent } = await supabase.from("cron_run_log")
      .select("job_name, status, started_at, error_message")
      .gte("started_at", new Date(Date.now() - 7 * 24 * 3600_000).toISOString())
      .order("started_at", { ascending: false }).limit(3000);
    const byJob = new Map<string, any[]>();
    for (const r of recent ?? []) { const l = byJob.get(r.job_name) ?? []; if (l.length < 5) l.push(r); byJob.set(r.job_name, l); }
    for (const [name, runs] of byJob) {
      if (!shouldAlert(runs)) continue;
      const metric = `cron.consecutive_failures:${name}`;
      const { data: existing } = await supabase.from("automation_anomalies").select("id")
        .eq("metric", metric).is("acknowledged_at", null).gte("created_at", since).limit(1);
      if (existing?.length) continue;
      await supabase.from("automation_anomalies").insert({
        metric, observed: leadingFailures(runs), baseline: 0, delta_pct: null, severity: "critical", notified: false,
        context: { job_name: name, last_error: runs[0]?.error_message ?? (runs[0]?.status === "started" ? "Rulare blocată (nu s-a terminat în 2 ore)" : null), last_failed_at: runs[0]?.started_at },
      });
    }
  } catch (e) {
    console.error("[anomaly-notifier] cron_run_log detector error:", e);
  }

  // ============= STEP 0c: jurnalul de decizii WhatsApp — alerte cu termen =============
  // Fereastra de 24 de ore expiră în sub 4 ore cât proprietarul așteaptă
  // răspuns, și refuz fără do-not-contact scris. Alertele merg prin
  // jurnalul de decizii (deduplicate 24h per conversație), ca tăcerile să
  // devină vizibile în Admin, nu din captura lui Adrian (24 dec 2026).
  try {
    const in4h = new Date(Date.now() + 4 * 3600_000).toISOString();
    const { data: expiring } = await supabase.from("wa_conversations")
      .select("id, phone_normalized, status, last_inbound_at, last_outbound_at, window_expires_at")
      .gt("window_expires_at", new Date().toISOString())
      .lte("window_expires_at", in4h)
      .gte("last_inbound_at", since)
      .limit(100);
    for (const c of expiring ?? []) {
      if (["closed", "opted_out", "rejected", "refused", "withdrawn", "retras", "dnc"].includes(String(c.status))) continue;
      const awaiting = !c.last_outbound_at || String(c.last_outbound_at) < String(c.last_inbound_at);
      if (!awaiting) continue;
      const metric = `wa.decision.window_under_4h:${c.id}`;
      const { data: existing } = await supabase.from("automation_anomalies")
        .select("id").eq("metric", metric).is("acknowledged_at", null)
        .gte("created_at", since).limit(1);
      if (existing?.length) continue;
      await logWaDecision(supabase, {
        conversationId: c.id, phone: c.phone_normalized,
        route: "automation-anomaly-notifier", decision: "alert",
        reasonCode: "window_under_4h", windowExpiresAt: c.window_expires_at,
        awaitingReply: true,
      });
    }
  } catch (e) {
    console.error("[anomaly-notifier] wa window detector error:", e);
  }
  try {
    const { data: inbound } = await supabase.from("wa_messages")
      .select("conversation_id, content, created_at")
      .eq("direction", "inbound").gte("created_at", since)
      .order("created_at", { ascending: false }).limit(300);
    const latestByConv = new Map<string, { content: string | null }>();
    for (const m of inbound ?? []) {
      if (!latestByConv.has(m.conversation_id)) latestByConv.set(m.conversation_id, m);
    }
    for (const [conversationId, m] of latestByConv) {
      if (!m.content || !isClearRefusal(String(m.content))) continue;
      const { data: conv } = await supabase.from("wa_conversations")
        .select("id, phone_normalized, status, window_expires_at")
        .eq("id", conversationId).maybeSingle();
      if (!conv?.phone_normalized) continue;
      if (["opted_out", "refused", "withdrawn", "retras", "dnc"].includes(String(conv.status))) continue;
      const { data: dnc } = await supabase.from("wa_dnc_list")
        .select("id").in("phone_normalized", phoneVariants(conv.phone_normalized)).limit(1);
      if (dnc?.length) continue;
      const metric = `wa.decision.refusal_without_dnc:${conversationId}`;
      const { data: existing } = await supabase.from("automation_anomalies")
        .select("id").eq("metric", metric).is("acknowledged_at", null)
        .gte("created_at", since).limit(1);
      if (existing?.length) continue;
      await logWaDecision(supabase, {
        conversationId, phone: conv.phone_normalized,
        route: "automation-anomaly-notifier", decision: "alert",
        reasonCode: "refusal_without_dnc", hasDnc: false,
        windowExpiresAt: conv.window_expires_at, awaitingReply: false,
      });
    }
  } catch (e) {
    console.error("[anomaly-notifier] wa refusal detector error:", e);
  }

  const { data: anomalies, error } = await supabase
    .from("automation_anomalies")
    .select("id, metric, severity, observed, baseline, delta_pct, context, created_at")
    .eq("notified", false)
    .is("acknowledged_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(50);


  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!anomalies || anomalies.length === 0) {
    return new Response(
      JSON.stringify({ ok: true, anomalies: 0, sent: 0, dry_run: dryRun, auto_acknowledged: autoAcknowledged }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  // Recipient: din system_health_thresholds.daily_report_email, fallback constant
  const { data: cfg } = await supabase
    .from("system_health_thresholds").select("daily_report_email").maybeSingle();
  const recipients: string[] = String(cfg?.daily_report_email || "info@realtrust.ro")
    .split(/[,;]/).map((s) => s.trim()).filter((s) => s.includes("@"));

  const critical = anomalies.filter((a) => a.severity === "critical");
  const warnings = anomalies.filter((a) => a.severity === "warning");
  const info = anomalies.filter((a) => a.severity === "info");

  let sent = 0;
  if (!dryRun && recipients.length > 0) {
    try {
      // Contractul real al send-transactional-email: templateName înregistrat
      // în registry, recipientEmail per destinatar și templateData. Vechiul
      // payload to/subject/html cu template_name inexistent dădea 404 -> 500
      // și a dezactivat jobul pe 14 decembrie.
      const templateData = {
        anomalies: anomalies.map((a) => ({
          metric: a.metric,
          severity: a.severity,
          observed: a.observed,
          baseline: a.baseline,
          created_at: a.created_at,
        })),
        critical: critical.length,
        warnings: warnings.length,
        info: info.length,
      };
      for (const recipientEmail of recipients) {
        // send-transactional-email recunoaște apelul intern doar prin
        // x-webhook-secret (= cheia de serviciu) sau x-cron-secret
        // (_shared/cronAuth.ts:isInternalCall); Authorization-ul pus automat
        // de functions.invoke nu ajunge, apelul cădea pe verificarea de
        // administrator și era respins (HTTP 500 la reactivare, 16 dec 2026).
        const { error: sendErr } = await supabase.functions.invoke("send-transactional-email", {
          headers: { "x-webhook-secret": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "" },
          body: {
            templateName: "automation-anomaly-notifier",
            recipientEmail,
            templateData,
            idempotencyKey: `anomaly-${new Date().toISOString().slice(0, 13)}-${recipientEmail}`,
            purpose: "transactional",
          },
        });
        if (sendErr) throw sendErr;
        sent += 1;
      }
      await postAlertWebhook(supabase, {
        event: "automation_anomalies", count: anomalies.length, critical: critical.length,
        items: anomalies.slice(0, 20).map((a) => ({ metric: a.metric, severity: a.severity, observed: a.observed, context: a.context, created_at: a.created_at })),
      });
      // Marchează notificate doar după trimitere reușită la toți destinatarii.
      const ids = anomalies.map((a) => a.id);
      await supabase.from("automation_anomalies").update({ notified: true }).in("id", ids);
    } catch (e) {
      return new Response(
        JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e), anomalies: anomalies.length }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      auto_acknowledged: autoAcknowledged,
      anomalies: anomalies.length,
      sent,
      dry_run: dryRun,
      would_notify: dryRun ? anomalies.length : undefined,
      recipients,
      breakdown: { critical: critical.length, warning: warnings.length, info: info.length },
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
