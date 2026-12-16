// Automatic SEO alerting: raises admin alerts for (a) indexing errors reported
// by the latest GSC inspection snapshot and (b) frequently hit 404 URLs.
// Runs daily via pg_cron and on demand from /admin.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { sendTeamEmail } from "../_shared/teamEmail.ts";
import { isInternalCall } from "../_shared/cronAuth.ts";
import { escapeHtml } from "../_shared/htmlEscape.ts";
import { isRedirectCoverage, realIndexingIssues } from "../_shared/gscIndexingClassification.ts";
import { traceRedirect, type FetchLike } from "../_shared/redirectTrace.ts";
import { indexingAlertKey, indexingBreakdown, isSnapshotStale, snapshotAgeHours } from "../_shared/seoAlertBreakdown.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
};

const ALERT_EMAIL = "adicosti@gmail.com";
const DEDUPE_WINDOW_H = 24;

interface NewAlert {
  alert_type: "indexing" | "not_found" | "stale_data";
  alert_key: string;
  title: string;
  severity: "warning" | "error";
  details: Record<string, unknown>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // pg_cron calls with x-cron-secret; admins call with their JWT.
  if (!(await isInternalCall(req))) {
    const auth = await requireAdmin(req, corsHeaders);
    if (!auth.ok) return auth.response!;
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  // Configurable thresholds (admin panel) with safe fallbacks.
  const { data: settings } = await admin
    .from("seo_alert_settings")
    .select(
      "min_404_hits, min_indexing_issues, webhook_min_severity, email_enabled, webhook_enabled, auto_reindex_on_alert",
    )
    .maybeSingle();

  let threshold = Number(settings?.min_404_hits ?? 5);
  const minIndexingIssues = Number(settings?.min_indexing_issues ?? 1);
  const webhookMinSeverity = (settings?.webhook_min_severity ?? "warning") as "warning" | "error";
  const emailEnabled = settings?.email_enabled !== false;
  const webhookEnabled = settings?.webhook_enabled !== false;
  const autoReindex = settings?.auto_reindex_on_alert === true;

  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const t = Number(body?.min_hits);
      if (Number.isFinite(t) && t >= 2 && t <= 1000) threshold = Math.floor(t);
    }
  } catch { /* ignore */ }
  if (!Number.isFinite(threshold) || threshold < 2) threshold = 5;


  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const candidates: NewAlert[] = [];

  // 1. Indexing errors from the most recent inspection snapshot.
  const { data: snap } = await admin
    .from("seo_indexing_snapshots")
    .select("id, created_at, checked_pages, issues_count, issues")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Indexing coverage summary (indexed vs not indexed), not just error counts.
  const checkedPages = Number(snap?.checked_pages ?? 0);
  // Re-classify stored issues so correct canonical alternates (also in snapshots
  // saved before the classifier existed) never count as unindexed pages.
  type StoredIssue = { url?: string; verdict?: string; coverageState?: string; redirectCheck?: { clean: boolean } | null };
  const storedIssues: StoredIssue[] = Array.isArray(snap?.issues) ? (snap!.issues as StoredIssue[]) : [];
  // "Page with redirect" rows saved without a redirect check are followed now;
  // the check is written back so the saved snapshot and the admin panel agree.
  let annotated = false;
  for (const issue of storedIssues) {
    if (!issue.url || issue.redirectCheck || !isRedirectCoverage(issue.coverageState)) continue;
    issue.redirectCheck = await traceRedirect(issue.url, fetch as unknown as FetchLike);
    annotated = true;
  }
  const snapIssues = realIndexingIssues(storedIssues);
  if (snap && annotated) {
    await admin.from("seo_indexing_snapshots")
      .update({ issues: storedIssues, issues_count: snapIssues.length })
      .eq("id", snap.id);
  }
  const issuesCount = Array.isArray(snap?.issues) ? snapIssues.length : Number(snap?.issues_count ?? 0);
  const indexingSummary = {
    checked_pages: checkedPages,
    not_indexed: issuesCount,
    indexed: Math.max(checkedPages - issuesCount, 0),
    snapshot_at: snap?.created_at ?? null,
  };

  const breakdown = indexingBreakdown(snapIssues);
  if (isSnapshotStale(snap?.created_at)) {
    candidates.push({
      alert_type: "stale_data",
      alert_key: "indexing-snapshot-stale",
      title: snap
        ? `Date de indexare vechi: ultimul snapshot are ${Math.round(snapshotAgeHours(snap.created_at) ?? 0)} ore`
        : "Nu există niciun snapshot de indexare Google",
      severity: "warning",
      details: { ...indexingSummary, stale_hours: snapshotAgeHours(snap?.created_at) },
    });
  } else if (snap && issuesCount >= minIndexingIssues) {
    candidates.push({
      alert_type: "indexing",
      // Stable across snapshots: the same causes+counts never re-alert daily.
      alert_key: indexingAlertKey(breakdown),
      title: `${issuesCount} pagini neindexate din ${checkedPages} verificate` +
        (breakdown.length ? ` (${breakdown.map((b) => `${b.label}: ${b.count}`).join(", ")})` : ""),
      severity: "error",
      details: {
        ...indexingSummary,
        issues_count: issuesCount,
        breakdown,
        issues: snapIssues,
      },
    });
  }


  // 2. Frequently hit 404 URLs in the last 24h.
  const { data: notFound } = await admin
    .from("admin_404_logs")
    .select("path, hits, referrer, last_seen_at")
    .gte("last_seen_at", since)
    .gte("hits", threshold)
    .order("hits", { ascending: false })
    .limit(20);

  for (const row of notFound ?? []) {
    candidates.push({
      alert_type: "not_found",
      alert_key: `404:${row.path}`,
      title: `404 frecvent: ${row.path} (${row.hits} accesări în total, văzut în ultimele 24h)`,
      severity: "warning",
      details: { path: row.path, hits_total: row.hits, referrer: row.referrer, last_seen_at: row.last_seen_at },
    });
  }

  // Dedupe: an open alert with the same identity blocks re-raising at any age;
  // a resolved one blocks for 7 days, so daily runs stop spamming the same issue.
  const resolvedSince = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const created: NewAlert[] = [];
  for (const c of candidates) {
    const { data: existing } = await admin
      .from("seo_alerts")
      .select("id, resolved_at")
      .eq("alert_type", c.alert_type)
      .eq("alert_key", c.alert_key)
      .order("created_at", { ascending: false })
      .limit(5);
    const blocked = (existing ?? []).some(
      (e) => !e.resolved_at || e.resolved_at >= resolvedSince,
    );
    if (blocked) continue;
    const { error } = await admin.from("seo_alerts").insert({ ...c, notified_at: null });
    if (!error) created.push(c);
  }

  // One digest email per run.
  let emailed = false;
  if (created.length > 0 && emailEnabled) {
    const rows = created
      .map((c) => `<tr><td>${escapeHtml(c.alert_type)}</td><td>${escapeHtml(c.title)}</td></tr>`)
      .join("");
    const res = await sendTeamEmail(
      {
        to: ALERT_EMAIL,
        subject: `[SEO Alert] ${created.length} alerte noi pe realtrust.ro`,
        html: `<h2>Alerte SEO noi</h2>
          <table border="1" cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:13px">
          <tr style="background:#f3f4f6"><th>Tip</th><th>Detaliu</th></tr>${rows}</table>
          <p><a href="https://realtrust.ro/admin?tab=seo-optimizer#seo-alerte" style="background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-family:sans-serif">Deschide alertele SEO (Admin → SEO AI)</a></p>
          <p style="color:#6b7280;font-family:sans-serif;font-size:12px">Panoul „Alerte SEO” se află în tabul <strong>SEO AI</strong> din /admin.</p>`,
        source: "seo-alert-monitor",
      },
      admin,
    );
    emailed = res.sent;
    if (emailed) {
      await admin
        .from("seo_alerts")
        .update({ notified_at: new Date().toISOString() })
        .in("alert_key", created.map((c) => c.alert_key))
        .is("notified_at", null)
        .gte("created_at", since);
    }
  }

  // Webhook notification (WhatsApp / Make.com) — one payload per run.
  const severityRank = { warning: 1, error: 2 } as const;
  const runSeverity: "warning" | "error" = created.some((c) => c.severity === "error")
    ? "error"
    : "warning";
  const severityPasses = severityRank[runSeverity] >= severityRank[webhookMinSeverity];

  let webhooked = false;
  const webhookUrl = Deno.env.get("WHATSAPP_ALERT_WEBHOOK_URL") || Deno.env.get("LEAD_WEBHOOK_URL");
  if (created.length > 0 && webhookUrl && webhookEnabled && severityPasses) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "seo_alert",
          site: "realtrust.ro",
          count: created.length,
          severity: runSeverity,
          message: `⚠️ ${created.length} alerte SEO noi pe realtrust.ro:\n` +
            created.slice(0, 10).map((c) => `• ${c.title}`).join("\n"),
          alerts: created.map((c) => ({
            alert_type: c.alert_type,
            alert_key: c.alert_key,
            title: c.title,
            severity: c.severity,
          })),
          admin_url: "https://realtrust.ro/admin?tab=seo-optimizer#seo-alerte",
          sent_at: new Date().toISOString(),
        }),
      });
      webhooked = res.ok;
    } catch (e) {
      console.error("[seo-alert-monitor] webhook failed", e);
    }
    if (webhooked) {
      await admin
        .from("seo_alerts")
        .update({ webhook_sent_at: new Date().toISOString() })
        .in("alert_key", created.map((c) => c.alert_key))
        .is("webhook_sent_at", null)
        .gte("created_at", since);
    }
  }

  // Optional: push the affected URLs straight to re-indexing.
  let reindexed: number | null = null;
  if (created.length > 0 && autoReindex) {
    const urls = collectAlertUrls(created);
    if (urls.length > 0) {
      try {
        const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/reindex-dynamic-urls`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({ urls, triggered_by: "seo-alert-monitor", submit_google: false }),
        });
        reindexed = res.ok ? urls.length : 0;
      } catch (e) {
        console.error("[seo-alert-monitor] auto reindex failed", e);
        reindexed = 0;
      }
    }
  }

  return json({
    ok: true,
    checked: candidates.length,
    created: created.length,
    emailed,
    webhooked,
    reindexed,
    threshold,
    min_indexing_issues: minIndexingIssues,
    indexing: { ...indexingSummary, breakdown, stale: isSnapshotStale(snap?.created_at) },
  });

});

/** Extracts every absolute/relative URL referenced by a batch of alerts. */
function collectAlertUrls(alerts: NewAlert[]): string[] {
  const out = new Set<string>();
  const push = (value: unknown) => {
    if (typeof value !== "string" || !value) return;
    if (value.startsWith("/")) out.add(`https://realtrust.ro${value}`);
    else if (value.startsWith("https://realtrust.ro")) out.add(value);
  };
  for (const a of alerts) {
    push(a.details?.path);
    const issues = a.details?.issues;
    if (Array.isArray(issues)) {
      for (const issue of issues) {
        if (typeof issue === "string") push(issue);
        else if (issue && typeof issue === "object") {
          const rec = issue as Record<string, unknown>;
          push(rec.url ?? rec.path ?? rec.loc);
        }
      }
    }
  }
  return [...out].slice(0, 200);
}

