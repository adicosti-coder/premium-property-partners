// wa-outbound-queue-worker — golește coada de mesaje inițiale (marketing template)
// către proprietarii extrași de scraper. Rulează pe cron sau manual din Admin.
// Internal-only (cron secret / service role) sau admin.
import { outreachWindow } from "../_shared/ownerOutreachPolicy.ts";
import { OWNER_RECONTACT_SOURCE } from "../_shared/waOwnerRecontact.ts";
import { ESTIMATE_FOLLOWUP_SOURCE } from "../_shared/estimateFollowup.ts";
import { ensureEstimateFollowupTemplate } from "../_shared/estimateFollowupTemplate.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { isInternalWaNumber } from "../_shared/waInternalNumbers.ts";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { isInternalCall } from "../_shared/cronAuth.ts";
import { fetchWithRetry } from "../_shared/fetchRetry.ts";
import { drainMakeRelayDlq, relayToMake } from "../_shared/makeRelay.ts";
import { preferredPublishConsentTemplate } from "../_shared/waPreferredTemplate.ts";
import { loadTwoStepFlowState } from "../_shared/waAutoSendGuard.ts";
import { queueGuardDecision, queueSourceCategory, queueTemplateParams } from "../_shared/waQueueGuardPolicy.ts";
import {
  PUBLISH_RECONFIRMATION_SOURCE, PUBLISH_RECONFIRMATION_TEMPLATE,
  reconfirmationDecision, reconfirmationParamsValid, reconfirmationWindow,
} from "../_shared/publishReconfirmation.ts";
import { canonicalWaPhone, markPhoneSent, phoneVariants, releasePhoneSend, reservePhoneSend, toWaDigits } from "../_shared/waPhone.ts";
import { consentAnalysisUrl, isPublishConsentTemplate } from "../_shared/waPublishConsentTemplate.ts";
import { autoOutreachBlockReason, AUTO_OUTREACH_BLOCK_LABELS, AUTO_OUTREACH_MAX_AGE_DAYS, COLD_OUTREACH_SOURCES, isAgencyProspect } from "../_shared/ownerOutreachEligibility.ts";
import {
  automationWindowOpen, bucharestDayStartUtc, dailyCapReached, FIRST_CONTACT_SOURCES,
  isOwnerOutreachAutomationEnabled, OWNER_OUTREACH_AUTO_SOURCE,
  OWNER_OUTREACH_DAILY_CAP,
} from "../_shared/ownerOutreachAutomation.ts";
import {
  WA_OWNER_OUTREACH_TEMPLATE, WA_OWNER_TWO_STEP_TEMPLATE, isIshoListing,
  isOwnerOutreachTemplate, twoStepTemplateParams,
} from "../_shared/waOwnerOutreachTemplate.ts";
import { ensureOwnerTwoStepTemplate } from "../_shared/ownerTwoStepTemplate.ts";
import {
  isTakeoverTestTemplate, takeoverTestParams,
} from "../_shared/ownerTakeoverTestPolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const MAX_ATTEMPTS = 3;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  if (!(await isInternalCall(req))) {
    const auth = await requireAdmin(req, corsHeaders);
    if (!auth.ok) return auth.response!;
  }

  let body: { batch_size?: number; queue_id?: string; force?: boolean; test_single?: boolean; dry_run?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const batchSize = Math.min(50, Math.max(1, Number(body.batch_size) || 10));
  const force = body.force === true;
  const dryRun = body.dry_run === true;

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const internalSecret = Deno.env.get("WA_ANDREI_INTERNAL_SECRET") || "";
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // ── Dry-run: starea contorului comun de prim contact, fără scrieri ────────
  if (dryRun) {
    const sbDry = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const dayStart = bucharestDayStartUtc(new Date()).toISOString();
    const [{ count: sentToday }, { data: pendingRows }, { data: settingsRow }] = await Promise.all([
      sbDry.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["sent", "replied"]).gte("sent_at", dayStart),
      sbDry.from("wa_outbound_queue").select("source, status")
        .in("source", [...FIRST_CONTACT_SOURCES]).in("status", ["pending", "failed"]),
      sbDry.from("wa_agent_settings").select("outbound_paused, outbound_max_per_day, outbound_send_end_hour").eq("id", 1).maybeSingle(),
    ]);
    const pendingBySource: Record<string, number> = {};
    for (const r of pendingRows ?? []) pendingBySource[String(r.source)] = (pendingBySource[String(r.source)] ?? 0) + 1;
    return json({
      ok: true, dry_run: true,
      first_contact: {
        sources: [...FIRST_CONTACT_SOURCES], cap: OWNER_OUTREACH_DAILY_CAP,
        sent_today: sentToday ?? 0,
        remaining_today: Math.max(0, OWNER_OUTREACH_DAILY_CAP - (sentToday ?? 0)),
        window_open: automationWindowOpen(new Date()), window: "09:00-19:00 Europe/Bucharest",
        pending_by_source: pendingBySource,
        force_bypasses_gate: false,
      },
      outbound_paused: settingsRow?.outbound_paused ?? null,
      settings_max_per_day: settingsRow?.outbound_max_per_day ?? null,
      settings_send_end_hour: settingsRow?.outbound_send_end_hour ?? null,
    });
  }

  // ── Mesaje rămase „în trimitere” după un timeout de funcție ────────────────
  // NU le mai repunem automat în coadă: apelul către Meta poate să fi plecat
  // deja, iar retrimiterea ar produce exact mesajul duplicat. Le marcăm
  // „eșuat — verifică manual”; din Admin se pot retrimite conștient.
  try {
    const staleBefore = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data: unstuck } = await supabase
      .from("wa_outbound_queue")
      .update({ status: "failed", last_error: "trimitere întreruptă — posibil trimis, nu se retrimite automat" })
      .eq("status", "sending")
      .lt("updated_at", staleBefore)
      .select("id");
    if (unstuck?.length) {
      console.warn(`[wa-outbound-worker] ${unstuck.length} stuck 'sending' rows → failed (no auto-resend)`);
    }
  } catch (e) {
    console.error("[wa-outbound-worker] stuck reset failed:", e);
  }

  // ── Reia notificările Make.com respinse anterior (ex: „Queue is full") ─────
  let makeRelayRetry: Awaited<ReturnType<typeof drainMakeRelayDlq>> | null = null;
  try {
    makeRelayRetry = await drainMakeRelayDlq(supabase, 20);
  } catch (e) {
    console.error("[wa-outbound-worker] make relay drain failed:", e);
  }

  // ── Anti-spam / Meta rate limit guard ──────────────────────────────────────
  const { data: settings } = await supabase
    .from("wa_agent_settings")
    .select(
      "outbound_max_per_hour, outbound_max_per_day, outbound_min_delay_seconds, outbound_max_delay_seconds, outbound_auto_pause_enabled, outbound_min_delivery_rate, outbound_max_consecutive_failures, outbound_paused, outbound_pause_reason, outbound_send_start_hour, outbound_send_end_hour, outbound_send_days",
    )
    .eq("id", 1)
    .maybeSingle();

  const maxPerHour = Math.max(0, Number(settings?.outbound_max_per_hour ?? 20));
  const maxPerDay = Math.max(0, Number(settings?.outbound_max_per_day ?? 100));
  const minDelay = Math.max(0, Number(settings?.outbound_min_delay_seconds ?? 30));
  const maxDelay = Math.max(minDelay, Number(settings?.outbound_max_delay_seconds ?? 90));
  const autoPauseEnabled = settings?.outbound_auto_pause_enabled !== false;
  const minDeliveryRate = Math.max(0, Number(settings?.outbound_min_delivery_rate ?? 80));
  const maxConsecutiveFailures = Math.max(1, Number(settings?.outbound_max_consecutive_failures ?? 3));

  // ── Safety switch: worker în pauză (manual sau auto) ───────────────────────
  if (settings?.outbound_paused === true && !force) {
    return json({
      ok: true,
      processed: 0,
      paused: true,
      pause_reason: settings?.outbound_pause_reason ?? "auto_pause",
    });
  }

  // ── Orar de liniște: mesajele pleacă doar în fereastra permisă (Bucharest) ─
  const startHour = Math.min(23, Math.max(0, Number(settings?.outbound_send_start_hour ?? 9)));
  const endHour = Math.min(24, Math.max(startHour + 1, Number(settings?.outbound_send_end_hour ?? 20)));
  const allowedDays: number[] = Array.isArray(settings?.outbound_send_days) && settings!.outbound_send_days.length
    ? (settings!.outbound_send_days as number[]).map(Number)
    : [1, 2, 3, 4, 5, 6];

  const roNow = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Europe/Bucharest" }),
  );
  const roHour = roNow.getHours();
  const roDay = roNow.getDay(); // 0 = duminică
  const inSendWindow = allowedDays.includes(roDay) && roHour >= startHour && roHour < endHour;

  if (!inSendWindow && !force) {
    return json({
      ok: true,
      processed: 0,
      outside_send_window: true,
      local_time: `${String(roHour).padStart(2, "0")}:${String(roNow.getMinutes()).padStart(2, "0")}`,
      window: `${startHour}:00–${endHour}:00`,
      allowed_days: allowedDays,
    });
  }

  /** Oprește worker-ul și notifică adminii. */
  const autoPause = async (reason: string, detail: Record<string, unknown>) => {
    await supabase
      .from("wa_agent_settings")
      .update({
        outbound_paused: true,
        outbound_paused_at: new Date().toISOString(),
        outbound_pause_reason: reason,
      })
      .eq("id", 1);

    try {
      const { data: admins } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");
      const rows = (admins ?? []).map((a: { user_id: string }) => ({
        user_id: a.user_id,
        type: "warning",
        title: "WhatsApp outbound pus pe pauză automat",
        message: `Protecția numărului s-a activat: ${reason}. ${JSON.stringify(detail)}`,
        action_url: "/admin/whatsapp-queue",
        action_label: "Vezi coada",
      }));
      if (rows.length) await supabase.from("user_notifications").insert(rows);
    } catch (e) {
      console.error("[wa-outbound-worker] admin notify failed:", e);
    }
    console.error(`[wa-outbound-worker] AUTO-PAUSE: ${reason}`, detail);
  };

  // ── Health check pre-run: rata de livrare + erori consecutive Meta ─────────
  if (autoPauseEnabled && !force) {
    const since = new Date(Date.now() - 24 * 3_600_000).toISOString();

    // Protecția numărului: erorile Meta de calitate/spam opresc imediat coada.
    const { data: riskRows } = await supabase
      .from("wa_outbound_queue")
      .select("last_error")
      .eq("status", "failed")
      .gte("updated_at", since)
      .limit(100);
    const META_RISK = /\b(131048|131056|368|130497|131031|130429)\b/;
    const risky = (riskRows ?? []).filter((r) => META_RISK.test(r.last_error ?? ""));
    if (risky.length) {
      await autoPause("meta_quality_risk", {
        errors: risky.length,
        sample: String(risky[0].last_error ?? "").slice(0, 200),
      });
      return json({ ok: true, processed: 0, paused: true, meta_quality_risk: risky.length });
    }

    const { data: recent } = await supabase
      .from("wa_outbound_queue")
      .select("status, delivered_at, read_at, replied_at, sent_at, last_error")
      .gte("sent_at", since)
      .not("sent_at", "is", null)
      .order("sent_at", { ascending: false })
      .limit(200);

    // Rata de livrare se calculează doar pe mesajele cu rezultat cunoscut
    // (confirmate livrate sau respinse de Meta). Confirmările lipsă nu sunt eșecuri.
    const rows = recent ?? [];
    const delivered = rows.filter((r) => r.delivered_at || r.read_at || r.replied_at).length;
    const rejected = rows.filter((r) => r.status === "failed" && !/131026/.test(r.last_error ?? "")).length;
    const known = delivered + rejected;
    if (known >= 10) {
      const rate = Math.round((delivered / known) * 100);
      if (rate < minDeliveryRate) {
        await autoPause("delivery_rate_low", {
          delivery_rate: rate,
          threshold: minDeliveryRate,
          sample: known,
        });
        return json({ ok: true, processed: 0, paused: true, delivery_rate: rate });
      }
    }

    // Doar eșecurile din ultimele 24h care țin de sănătatea numărului.
    // Erorile de configurare a șablonului (404 / 132001) nu blochează coada.
    const { data: lastAttempts } = await supabase
      .from("wa_outbound_queue")
      .select("status, last_error")
      .in("status", ["sent", "failed", "replied"])
      .gte("updated_at", since)
      .order("updated_at", { ascending: false })
      .limit(maxConsecutiveFailures * 3);
    const TEMPLATE_CFG = /template_invalid|http_404|132001|does not exist/i;
    const attempts = (lastAttempts ?? [])
      .filter((a) => !(a.status === "failed" && TEMPLATE_CFG.test(a.last_error ?? "")))
      .slice(0, maxConsecutiveFailures);
    if (
      attempts.length >= maxConsecutiveFailures &&
      attempts.every((a) => a.status === "failed")
    ) {
      await autoPause("consecutive_meta_failures", {
        consecutive_failures: attempts.length,
        threshold: maxConsecutiveFailures,
      });
      return json({ ok: true, processed: 0, paused: true, consecutive_failures: attempts.length });
    }
  }

  let allowance = batchSize;
  if (!force) {
    const nowMs = Date.now();
    const [{ count: hourCount }, { count: dayCount }] = await Promise.all([
      supabase
        .from("wa_outbound_queue")
        .select("id", { count: "exact", head: true })
        .eq("status", "sent")
        .gte("sent_at", new Date(nowMs - 3_600_000).toISOString()),
      supabase
        .from("wa_outbound_queue")
        .select("id", { count: "exact", head: true })
        .eq("status", "sent")
        .gte("sent_at", new Date(nowMs - 86_400_000).toISOString()),
    ]);
    allowance = Math.min(
      batchSize,
      Math.max(0, maxPerHour - (hourCount ?? 0)),
      Math.max(0, maxPerDay - (dayCount ?? 0)),
    );
    if (allowance <= 0) {
      return json({
        ok: true,
        processed: 0,
        rate_limited: true,
        sent_last_hour: hourCount ?? 0,
        sent_last_day: dayCount ?? 0,
        max_per_hour: maxPerHour,
        max_per_day: maxPerDay,
      });
    }
  }

  // ── Curățare: mesajele necontactate pentru anunțuri mai vechi decât limita
  // aprobată de vechime (30 de zile, AUTO_OUTREACH_MAX_AGE_DAYS — aceeași ca
  // la baleiere/eligibilitate) se anulează. Un prag mai mic aici anula la
  // trimitere anunțuri puse corect în coadă de baleiere (24 dec 2026: două
  // anunțuri de 13–14 zile anulate la deschiderea ferestrei).
  const testSingle = body.test_single === true;
  const trace: { step: string; ok: boolean; detail: string }[] = [];
  const T = (step: string, ok: boolean, detail: string) => { if (testSingle) trace.push({ step, ok, detail }); };
  if (!body.queue_id) {
    const cutoff = new Date(Date.now() - AUTO_OUTREACH_MAX_AGE_DAYS * 86_400_000).toISOString();
    const { data: stale } = await supabase
      .from("wa_outbound_queue")
      .select("id, created_at, source, prospect_listing_id, prospect_listings(created_at)")
      .eq("status", "pending")
      .is("sent_at", null)
      .limit(500);
    const staleIds = (stale ?? [])
      // Reconfirmarea privește tocmai anunțuri vechi, ascunse din
      // octombrie: excepția e doar pentru sursa dedicată verificată mai
      // jos (acord nerevocat, număr din acord, anunț ascuns), nu pentru
      // orice rând vechi.
      .filter((r: any) => r.source !== PUBLISH_RECONFIRMATION_SOURCE &&
        (r.prospect_listings?.created_at ?? r.created_at) < cutoff)
      .map((r: any) => r.id);
    if (staleIds.length) {
      await supabase
        .from("wa_outbound_queue")
        .update({ status: "cancelled", last_error: `stale_over_${AUTO_OUTREACH_MAX_AGE_DAYS}_days`, updated_at: new Date().toISOString() })
        .in("id", staleIds);
    }
  }

  const SELECT_COLS =
    "id, created_at, phone_normalized, prospect_listing_id, template_name, template_language, template_params, attempts, conversation_id, source, priority, scheduled_at, prospect_listings(created_at, lead_score, seller_type, agency_suspicion_score, owner_sentiment, prospect_type, contact_name, title, tags, outreach_status, category, zone, location, rooms, size, price, source_url, short_code, do_not_call)";
  let query = supabase.from("wa_outbound_queue").select(SELECT_COLS);

  if (body.queue_id) {
    query = query.eq("id", body.queue_id).in("status", ["pending", "failed"]);
  } else {
    query = query
      .eq("status", "pending")
      .lte("scheduled_at", new Date().toISOString())
      .limit(300);
  }

  const { data: candidates, error } = await query;

  if (error) return json({ error: error.message }, 500);
  // Prioritate: anunțuri din ultimele 48h, apoi prioritatea cozii, scorul, cele mai noi primele.
  const recentCut = Date.now() - 48 * 3_600_000;
  const rank = (r: any) => {
    const created = Date.parse(r.prospect_listings?.created_at ?? "") || 0;
    return { fresh: created >= recentCut ? 1 : 0, pri: Number(r.priority ?? 0), score: Number(r.prospect_listings?.lead_score ?? 0), created };
  };
  const queue = (candidates ?? [])
    .map((r: any) => ({ r, k: rank(r) }))
    .sort((a, b) => b.k.fresh - a.k.fresh || b.k.pri - a.k.pri || b.k.score - a.k.score || b.k.created - a.k.created)
    .slice(0, body.queue_id || testSingle ? 1 : allowance)
    .map(({ r }) => r);
  if (!queue.length) return json({ ok: true, processed: 0, test_single: testSingle, trace: [{ step: "Selectare anunț", ok: false, detail: "Niciun mesaj eligibil în coadă acum" }] });
  if (testSingle) T("Selectare anunț", true, `Ales ${queue[0].id} · tel ${String(queue[0].phone_normalized).slice(0, 6)}*** · sursă ${queue[0].source ?? "—"}`);

  // ── Lock global: o singură rulare a cozii odată (anti-execuție paralelă) ──
  const LOCK_SCOPE = "wa-outbound-queue-worker";
  const LOCK_KEY = "global-run-lock";
  const lockExpires = new Date(Date.now() + 90_000).toISOString();
  const { error: lockErr } = await supabase
    .from("request_idempotency")
    .insert({ scope: LOCK_SCOPE, key: LOCK_KEY, expires_at: lockExpires });
  if (lockErr) {
    if (lockErr.code !== "23505") return json({ error: "lock_failed" }, 500);
    const { data: lockRow } = await supabase.from("request_idempotency")
      .select("expires_at").eq("scope", LOCK_SCOPE).eq("key", LOCK_KEY).maybeSingle();
    const stale = !lockRow || new Date(lockRow.expires_at).getTime() < Date.now();
    if (!stale) return json({ ok: true, processed: 0, skipped: "already_running", trace: [...trace, { step: "Lock global", ok: false, detail: "O altă rulare e în curs — oprit" }] });
    const { data: retaken } = await supabase.from("request_idempotency")
      .update({ expires_at: lockExpires })
      .eq("scope", LOCK_SCOPE).eq("key", LOCK_KEY).eq("expires_at", lockRow?.expires_at ?? "")
      .select("key");
    if (!retaken?.length) return json({ ok: true, processed: 0, skipped: "already_running" });
  }
  const releaseLock = async () => {
    await supabase.from("request_idempotency").delete()
      .eq("scope", LOCK_SCOPE).eq("key", LOCK_KEY).eq("expires_at", lockExpires);
  };
  T("Lock global", true, "Obținut (nicio altă rulare în paralel)");
  const sessionPhones = new Set<string>();

  const results: Record<string, unknown>[] = [];
  const startedAt = Date.now();
  let consecutiveFailures = 0;
  let permanentFailures = 0;
  // Rămâne loc pentru încă un ciclu de trimitere înainte de timeout-ul funcției.
  const TIME_BUDGET_MS = 40_000;

  let estimateTemplateStatus: string | null = null;
  const templateStatusByName = new Map<string, string>();
  // Automatizarea mesajelor către proprietari (17 dec 2026): comutator
  // fail-closed implicit oprit, fereastră 09:00–19:00, cap 10/zi.
  // Rândurile rămân în coadă (deferred), nu sunt anulate, cât timp e oprită.
  let automationEnabled: boolean | null = null;
  let automationSentToday: number | null = null;
  for (const [idx, item] of queue.entries()) {
    const isEstimateFollowup = item.source === ESTIMATE_FOLLOWUP_SOURCE;
    // Reconfirmarea publicării: luni–sâmbătă 09:00–19:00, inclusiv la
    // `force`. În afara ferestrei rândul se amână la următorul 09:05
    // permis (duminica se sare), nu se anulează și nu se trimite.
    if (item.source === PUBLISH_RECONFIRMATION_SOURCE) {
      const win = reconfirmationWindow(new Date());
      if (!win.open) {
        await supabase.from("wa_outbound_queue")
          .update({
            last_error: "amânat: reconfirmarea pleacă luni–sâmbătă 09:00–19:00",
            scheduled_at: win.nextSendAt.toISOString(),
          })
          .eq("id", item.id).in("status", ["pending", "failed"]);
        results.push({ id: item.id, status: "deferred", reason: "publish_reconfirmation_window" });
        continue;
      }
    }
    if (item.source === OWNER_OUTREACH_AUTO_SOURCE) {
      automationEnabled ??= await isOwnerOutreachAutomationEnabled(supabase);
      if (!automationEnabled) {
        results.push({ id: item.id, status: "deferred", reason: "automation_disabled" });
        continue;
      }
      if (!automationWindowOpen(new Date())) {
        results.push({ id: item.id, status: "deferred", reason: "automation_window" });
        continue;
      }
      if (automationSentToday === null) {
        const { count } = await supabase.from("wa_outbound_queue")
          .select("id", { count: "exact", head: true })
          .in("source", [...FIRST_CONTACT_SOURCES])
          .in("status", ["sent", "replied"])
          .gte("sent_at", bucharestDayStartUtc(new Date()).toISOString());
        automationSentToday = count ?? 0;
      }
      if (dailyCapReached(automationSentToday, 0)) {
        results.push({ id: item.id, status: "deferred", reason: "daily_cap" });
        continue;
      }
    }
    // Reluarea (30 de zile) și follow-up-ul după deschiderea linkului pleacă doar 09:00–19:00, ora României.
    if ((item.source === OWNER_RECONTACT_SOURCE || isEstimateFollowup) && !outreachWindow(new Date()).open) {
      results.push({ id: item.id, status: "deferred", reason: isEstimateFollowup ? "estimate_followup_window" : "owner_recontact_window" });
      continue;
    }
    // Follow-up-ul după deschiderea linkului e inițiat de noi (fără sesiune deschisă de 24h):
    // pleacă doar cu șablonul Meta aprobat; până atunci rămâne în coadă, vizibil în Centrul WhatsApp.
    if (isEstimateFollowup) {
      estimateTemplateStatus ??= await ensureEstimateFollowupTemplate();
      if (estimateTemplateStatus !== "APPROVED") {
        const note = `Necesită șablon Meta aprobat (${estimateTemplateStatus.split(":")[0]})`;
        await supabase.from("wa_outbound_queue")
          .update({ last_error: `în așteptare: ${note.toLowerCase()}`, scheduled_at: new Date(Date.now() + 2 * 3_600_000).toISOString() })
          .eq("id", item.id).eq("status", "pending");
        if (item.prospect_listing_id) {
          await supabase.from("prospect_listings").update({ estimate_followup_note: note })
            .eq("id", item.prospect_listing_id).eq("estimate_followup_status", "scheduled");
        }
        results.push({ id: item.id, status: "deferred", reason: "estimate_followup_template_not_approved", template_status: estimateTemplateStatus });
        continue;
      }
    }
    // Abordarea în 2 pași (Adrian, 19 dec 2026): primul contact pleacă doar
    // pe șablonul pasului 1 APPROVED la Meta; până la aprobare rândurile
    // rămân în coadă, amânate — nu se trimit pe alt text și nu consumă capul.
    // ISHO e blocat automat din flux.
    if (queueSourceCategory(item.source) === "first_contact") {
      const plGate = (item as any).prospect_listings ?? null;
      if (plGate && isIshoListing(plGate)) {
        await supabase.from("wa_outbound_queue")
          .update({ status: "cancelled", last_error: "blocat: ISHO exclus din fluxul de proprietari" })
          .eq("id", item.id).in("status", ["pending", "failed"]);
        results.push({ id: item.id, status: "blocked_isho" });
        continue;
      }
      const step1Template = isTakeoverTestTemplate(item.template_name)
        ? String(item.template_name) : WA_OWNER_TWO_STEP_TEMPLATE;
      if (!templateStatusByName.has(step1Template)) {
        templateStatusByName.set(step1Template, await ensureOwnerTwoStepTemplate(step1Template));
      }
      const twoStepTemplateStatus = templateStatusByName.get(step1Template)!;
      if (twoStepTemplateStatus !== "APPROVED") {
        await supabase.from("wa_outbound_queue")
          .update({
            last_error: `în așteptare: șablonul pasului 1 nu e încă aprobat la Meta (${twoStepTemplateStatus.split(":")[0]})`,
            scheduled_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
          })
          .eq("id", item.id).eq("status", "pending");
        results.push({ id: item.id, status: "deferred", reason: "two_step_template_not_approved", template_status: twoStepTemplateStatus });
        continue;
      }
    }
    // ── Normalizare unică E.164: "0733…", "+40733…", "40733…" = același număr ──
    const rawPhone = item.phone_normalized;
    const canon = canonicalWaPhone(rawPhone);
    const phoneDigits = toWaDigits(rawPhone);
    const variants = phoneVariants(rawPhone);
    T("Normalizare număr", !!canon, canon ? `${String(rawPhone)} → ${phoneDigits}` : `Număr invalid: ${String(rawPhone)}`);
    if (!canon || !phoneDigits) {
      await supabase.from("wa_outbound_queue")
        .update({ status: "cancelled", last_error: "număr de telefon invalid (nu poate fi normalizat)" })
        .eq("id", item.id).in("status", ["pending", "failed"]);
      results.push({ id: item.id, status: "invalid_phone" });
      continue;
    }
    if (canon !== rawPhone) {
      await supabase.from("wa_outbound_queue").update({ phone_normalized: canon }).eq("id", item.id);
      item.phone_normalized = canon;
    }
    // ── Agenții (niciodată) și primul contact la rece doar privat cu scor > 60 ──
    {
      const pl = (item as any).prospect_listings ?? null;
      const agency = !!pl && (isAgencyProspect(pl) || pl.outreach_status === "blocked_agency");
      const coldBlock = COLD_OUTREACH_SOURCES.has(String(item.source ?? ""))
        ? autoOutreachBlockReason(pl, { takeoverTestCohort: isTakeoverTestTemplate(item.template_name) })
        : null;
      const why = agency ? "blocked_agency" : coldBlock;
      T("Eligibilitate proprietar", !why, why ? `Blocat: ${AUTO_OUTREACH_BLOCK_LABELS[why]}` : "Particular confirmat");
      if (why) {
        await supabase.from("wa_outbound_queue")
          .update({ status: "cancelled", last_error: `blocat: ${AUTO_OUTREACH_BLOCK_LABELS[why].toLowerCase()}` })
          .eq("id", item.id).in("status", ["pending", "failed"]);
        results.push({ id: item.id, status: why === "blocked_agency" ? "blocked_agency" : `blocked_${why}` });
        continue;
      }
    }
    // ── Listă excludere (DNC / agenții / refuzuri) ───────────────────────────
    const { data: dnc } = await supabase
      .from("wa_dnc_list")
      .select("reason, label")
      .in("phone_normalized", variants)
        .limit(1)
        .maybeSingle();

    const internalNo = isInternalWaNumber(phoneDigits);
    T("Listă excludere (DNC)", !dnc && !internalNo, internalNo ? "Blocat: număr intern RealTrust" : dnc ? `Blocat: ${dnc.label}` : "Numărul nu e în listă");
    if (dnc || internalNo) {
      await supabase
        .from("wa_outbound_queue")
        .update({
          status: "cancelled",
          last_error: internalNo ? "blocat: număr intern RealTrust" : `blocat: număr în lista de excludere (${dnc!.label}${dnc!.reason ? ` — ${dnc!.reason}` : ""})`,
        })
        .eq("id", item.id)
        .in("status", ["pending", "failed"]);
      results.push({ id: item.id, status: "blocked_dnc" });
      continue;
    }

    // ── Reconfirmarea publicării: acordul, numărul din acord, anunțul
    // ascuns, lista de agenții și trimiterea unică, verificate ÎNAINTE de
    // politica cozii, de rezervare și de Meta. Fail-closed: orice fapt
    // lipsă anulează rândul (publishReconfirmation.ts).
    if (item.source === PUBLISH_RECONFIRMATION_SOURCE) {
      const plRec = (item as any).prospect_listings ?? null;
      const { data: consents } = item.prospect_listing_id
        ? await supabase.from("wa_publish_consents")
          .select("id, phone_normalized, property_id, status, consented_at, published_at, revoked_at")
          .eq("prospect_listing_id", item.prospect_listing_id)
        : { data: [] };
      const consent = (consents ?? []).find((c: any) =>
        phoneVariants(c.phone_normalized).some((v: string) => variants.includes(v)));
      const { data: property } = consent?.property_id
        ? await supabase.from("properties")
          .select("needs_review, is_active").eq("id", consent.property_id).maybeSingle()
        : { data: null };
      const { data: agencyRow } = await supabase.from("agency_blocklist")
        .select("id").in("phone_normalized", variants).limit(1).maybeSingle();
      // O singură dată per proprietar, vreodată: alt rând de reconfirmare
      // trimis/în curs/eșuat sau în așteptare mai vechi, ori mesajul deja
      // livrat pe șablon, blochează rândul curent.
      const { data: otherRows } = await supabase.from("wa_outbound_queue")
        .select("id, status, created_at, phone_normalized, prospect_listing_id")
        .or(`source.eq.${PUBLISH_RECONFIRMATION_SOURCE},template_name.eq.${PUBLISH_RECONFIRMATION_TEMPLATE}`)
        .neq("id", item.id)
        .in("status", ["sent", "replied", "sending", "failed", "pending"]);
      const queueAlready = (otherRows ?? []).some((r: any) => {
        const sameOwner = phoneVariants(r.phone_normalized).some((v: string) => variants.includes(v)) ||
          (!!item.prospect_listing_id && r.prospect_listing_id === item.prospect_listing_id);
        if (!sameOwner) return false;
        if (r.status !== "pending") return true;
        return String(r.created_at ?? "") < String(item.created_at ?? "") ||
          (String(r.created_at ?? "") === String(item.created_at ?? "") && String(r.id) < String(item.id));
      });
      let messageAlready = false;
      if (!queueAlready) {
        const { data: recConvs } = await supabase.from("wa_conversations")
          .select("id").in("phone_normalized", variants);
        if (recConvs?.length) {
          const { data: recMsgs } = await supabase.from("wa_messages")
            .select("id").in("conversation_id", recConvs.map((c: any) => c.id))
            .eq("direction", "outbound").eq("template_name", PUBLISH_RECONFIRMATION_TEMPLATE)
            .is("error", null).limit(1);
          messageAlready = !!recMsgs?.length;
        }
      }
      const recDecision = reconfirmationDecision({
        consentStatus: consent?.status ?? (consents?.length ? "phone_mismatch" : null),
        revokedAt: consent?.revoked_at ?? null,
        consentedAt: consent?.consented_at ?? null,
        publishedAt: consent?.published_at ?? null,
        phoneMatchesAgreement: !!consent,
        propertyNeedsReview: property?.needs_review ?? null,
        propertyActive: property?.is_active ?? null,
        agencyBlocked: !!agencyRow || (!!plRec && (isAgencyProspect(plRec) || plRec.outreach_status === "blocked_agency")),
        doNotCall: plRec?.do_not_call === true,
        alreadySent: queueAlready || messageAlready,
        paramsValid: reconfirmationParamsValid(item.template_params),
      });
      T("Reconfirmare publicare", recDecision.action === "allow",
        recDecision.action === "allow" ? "Acord nerevocat, număr din acord, anunț ascuns" : recDecision.reasonRo);
      if (recDecision.action === "cancel") {
        await supabase.from("wa_outbound_queue")
          .update({ status: "cancelled", last_error: recDecision.reasonRo })
          .eq("id", item.id).in("status", ["pending", "failed"]);
        results.push({ id: item.id, status: recDecision.status });
        continue;
      }
    }

    // ── Politica cozii (Adrian, 24 dec 2026), ÎNAINTE de contor și de
    // rezervarea numărului: prim contact doar pe pasul 1, continuări doar
    // pe șablonul propriu (niciodată intro), sursă necunoscută anulată,
    // în fluxul în doi pași înainte de pasul 2 follow-up/reminder anulate.
    const { data: convRows } = await supabase
      .from("wa_conversations")
      .select("id, last_inbound_at, status")
      .in("phone_normalized", variants);
    const twoStepState = await loadTwoStepFlowState(
      supabase, canon, (convRows ?? []).map((c: any) => c.id),
    );
    const queueCategory = queueSourceCategory(item.source);
    const selectedTemplate = queueCategory === "first_contact"
      ? (isTakeoverTestTemplate(item.template_name) ? String(item.template_name) : WA_OWNER_TWO_STEP_TEMPLATE)
      : item.source === "publish_consent_request" || item.source === "publish_consent_reminder"
        ? await preferredPublishConsentTemplate()
        : item.template_name;
    const queueDecision = queueGuardDecision({
      source: item.source, templateName: selectedTemplate, twoStep: twoStepState,
    });
    T("Politica cozii", queueDecision.action === "allow",
      queueDecision.action === "allow" ? `Permis (${queueDecision.category})` : queueDecision.reasonRo);
    if (queueDecision.action === "cancel") {
      await supabase
        .from("wa_outbound_queue")
        .update({ status: "cancelled", last_error: queueDecision.reasonRo })
        .eq("id", item.id)
        .in("status", ["pending", "failed"]);
      results.push({ id: item.id, status: queueDecision.status });
      continue;
    }

    // Orice interacțiune inbound anterioară oprește definitiv primul
    // contact automat. Follow-up-ul NU mai e exceptat (24 dec 2026):
    // dacă proprietarul răspunde după punerea în coadă, reminderul se
    // anulează. Singura excepție e cererea de acord după pasul 2, unde
    // răspunsul proprietarului e chiar condiția trimiterii.
    if (queueDecision.replyCheckExempt && !queueDecision.stoppedCheckExempt) {
      // Reconfirmarea: răspunsul anterior e acordul însuși și nu blochează,
      // dar conversația închisă/transferată/dezabonată rămâne blocantă.
      const stoppedOnly = convRows?.some((conversation: any) =>
        ["closed", "handoff", "opted_out"].includes(String(conversation.status || ""))
      );
      T("Interacțiune anterioară / STOP", !stoppedOnly,
        stoppedOnly ? "Conversație închisă/dezabonată" : "Răspunsul anterior e acordul reconfirmat");
      if (stoppedOnly) {
        await supabase
          .from("wa_outbound_queue")
          .update({ status: "cancelled", last_error: "blocat: conversație închisă, transferată sau dezabonată" })
          .eq("id", item.id)
          .in("status", ["pending", "failed"]);
        results.push({ id: item.id, status: "blocked_stopped" });
        continue;
      }
    }
    if (!queueDecision.replyCheckExempt) {
      const hadPriorInteraction = convRows?.some((conversation: any) => conversation.last_inbound_at);
      const stopped = convRows?.some((conversation: any) =>
        ["closed", "handoff", "opted_out"].includes(String(conversation.status || ""))
      );
      T("Interacțiune anterioară / STOP", !(hadPriorInteraction || stopped), stopped ? "Conversație închisă/dezabonată" : hadPriorInteraction ? "Numărul a scris deja" : "Fără interacțiune anterioară");
      if (hadPriorInteraction || stopped) {
        await supabase
          .from("wa_outbound_queue")
          .update({
            status: "cancelled",
            last_error: stopped
              ? "blocat: conversație închisă, transferată sau dezabonată"
              : "blocat: există o interacțiune anterioară de la acest număr",
          })
          .eq("id", item.id)
          .in("status", ["pending", "failed"]);
        results.push({ id: item.id, status: stopped ? "blocked_stopped" : "blocked_prior_interaction" });
        continue;
      }
    }

    // ── Lock per număr în aceeași sesiune: max 1 mesaj / număr / rulare ──────
    T("Lock per număr în sesiune", !sessionPhones.has(phoneDigits), sessionPhones.has(phoneDigits) ? "Număr deja procesat în rulare" : "Primul mesaj către număr în această rulare");
    if (sessionPhones.has(phoneDigits)) {
      results.push({ id: item.id, status: "deferred", reason: "same_phone_this_session" });
      continue;
    }
    sessionPhones.add(phoneDigits);

    // ── Deduplicare: prim contact deja trimis către același număr ────────────
    // Continuările sunt intenționat mesaje ulterioare, deci exceptate de
    // dedup-ul de prim contact (rezervarea per număr rămâne mai jos).
    let alreadySent = false;
    if (!queueDecision.dedupExempt) {
      // Cheia de deduplicare phone_e164_once_ever: pentru prim contact nu
      // există fereastră de expirare (o dată per proprietar, vreodată);
      // cele 72h/24h rămân doar pentru celelalte trimiteri ne-reamintire.
      const firstContactDedup = queueDecision.isFirstContact;
      const dedupSince = new Date(Date.now() - 72 * 3_600_000).toISOString();
      const since24h = new Date(Date.now() - 24 * 3_600_000).toISOString();
      let sentQuery = supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .in("phone_normalized", variants).neq("id", item.id)
        .in("status", ["sent", "replied"]);
      if (!firstContactDedup) sentQuery = sentQuery.gte("sent_at", dedupSince);
      const [{ count: recentCount }, { count: inFlight }, { data: convs }] = await Promise.all([
        sentQuery,
        supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
          .in("phone_normalized", variants).neq("id", item.id)
          .eq("status", "sending"),
        supabase.from("wa_conversations").select("id").in("phone_normalized", variants),
      ]);
      T("Coadă: trimis în ultimele 72h", (recentCount ?? 0) === 0, `${recentCount ?? 0} mesaje trimise/răspunse către număr`);
      T("Coadă: în curs de trimitere", (inFlight ?? 0) === 0, `${inFlight ?? 0} mesaje „sending” către număr`);
      alreadySent = (recentCount ?? 0) > 0 || (inFlight ?? 0) > 0;
      if (!alreadySent && convs?.length) {
        // Verificare și pe mesajele efectiv livrate către Meta în ultimele 24h.
        let msgQuery = supabase
          .from("wa_messages").select("id", { count: "exact", head: true })
          .in("conversation_id", convs.map((c: any) => c.id))
          .eq("direction", "outbound").is("error", null)
          .not("wa_message_id", "is", null);
        if (!firstContactDedup) msgQuery = msgQuery.gte("created_at", since24h);
        const { count: msgCount } = await msgQuery;
        alreadySent = (msgCount ?? 0) > 0;
        T("WhatsApp: livrat în ultimele 24h", !alreadySent, `${msgCount ?? 0} mesaje confirmate de Meta`);
      }
    }

    if (queueDecision.dedupExempt) T("Deduplicare prim contact", true, "Continuare — exceptată intenționat");
    if (alreadySent) {
      T("Rezultat deduplicare", false, "Duplicat → marcat „Trimis”, nu se retrimite");
      await supabase
        .from("wa_outbound_queue")
        .update({
          status: "sent",
          last_error: "duplicat: prim contact deja trimis către acest număr — nu se retrimite",
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id)
        .in("status", ["pending", "failed"]);
      results.push({ id: item.id, status: "skipped_duplicate_marked_sent" });
      continue;
    }

    // Jitter uman între trimiteri succesive (anti-bot Meta)
    if (idx > 0 && !force && maxDelay > 0) {
      const waitMs = (minDelay + Math.random() * (maxDelay - minDelay)) * 1000;
      if (Date.now() - startedAt + waitMs > TIME_BUDGET_MS) {
        results.push({ id: item.id, status: "deferred", reason: "delay_budget" });
        break;
      }
      await new Promise((r) => setTimeout(r, waitMs));
    }

    // ── Contorul comun de prim contact (decizie Adrian, 18 dec 2026) ────────
    // Toate căile (automatizare, bulk, coada Meta, force/flush/retry, acorduri
    // în masă) trec pe aici: claim atomic în bază = maximum 10/zi, fereastră
    // 09:00–19:00, o singură dată per proprietar. `force` NU ocolește poarta,
    // nici pauza outbound pentru prim contact.
    let firstContactClaimed = false;
    if (queueDecision.isFirstContact) {
      if (settings?.outbound_paused === true) {
        results.push({ id: item.id, status: "deferred", reason: "outbound_paused" });
        continue;
      }
      const { data: gate, error: gateErr } = await supabase.rpc("claim_owner_first_contact", {
        p_phone: canon, p_source: String(item.source),
        p_prospect_listing_id: item.prospect_listing_id, p_queue_id: item.id,
      });
      const decision = (gate ?? {}) as { allowed?: boolean; reason?: string; sent_today?: number; cap?: number };
      T("Contor comun prim contact", !gateErr && decision.allowed === true,
        gateErr ? `Eroare poartă: ${gateErr.message}` : decision.allowed ? `Permis (${decision.sent_today ?? "?"}/${decision.cap ?? OWNER_OUTREACH_DAILY_CAP} azi)` : `Amânat/blocat: ${decision.reason ?? "necunoscut"}`);
      if (gateErr || decision.allowed !== true) {
        const reason = gateErr ? "first_contact_gate_error" : String(decision.reason ?? "first_contact_blocked");
        if (reason === "already_contacted") {
          await supabase.from("wa_outbound_queue")
            .update({ status: "cancelled", last_error: "blocat: proprietarul a mai primit un prim contact (o dată per proprietar)" })
            .eq("id", item.id).in("status", ["pending", "failed"]);
          results.push({ id: item.id, status: "blocked_already_contacted" });
        } else {
          // Cap atins / în afara ferestrei / eroare de poartă: rămâne în coadă
          // pentru următoarea fereastră, nu se anulează și nu se trimite.
          await supabase.from("wa_outbound_queue")
            .update({ last_error: `amânat de contorul comun: ${reason}`, scheduled_at: new Date(Date.now() + 30 * 60_000).toISOString() })
            .eq("id", item.id).in("status", ["pending", "failed"]);
          results.push({ id: item.id, status: "deferred", reason });
        }
        continue;
      }
      firstContactClaimed = true;
    }
    const releaseFirstContactClaim = async () => {
      if (!firstContactClaimed) return;
      firstContactClaimed = false;
      await supabase.rpc("release_owner_first_contact", { p_phone: canon, p_queue_id: item.id });
    };

    // Claim optimist: doar dacă e încă 'pending' (sau 'failed' la force send)
    const { data: claimed } = await supabase
      .from("wa_outbound_queue")
      .update({ status: "sending", attempts: (item.attempts ?? 0) + 1 })
      .eq("id", item.id)
      .in("status", force ? ["pending", "failed"] : ["pending"])

      .select("id")
      .maybeSingle();
    if (!claimed) { await releaseFirstContactClaim(); continue; }

    // ── Rezervare număr ÎNAINTE de apelul către Meta ─────────────────────────
    // Orice altă rulare (paralelă sau ulterioară) vede imediat că numărul e
    // „în curs de trimitere / trimis” și nu mai trimite, chiar dacă
    // confirmarea Meta întârzie. Reamintirile au propria cheie.
    const reserveKind = queueDecision.isFirstContact ? "queue-first-contact" : `queue-${item.source}`;
    const reserved = await reservePhoneSend(supabase, phoneDigits, reserveKind, 23 * 3_600_000, { queue_id: item.id });
    T("Rezervare număr înainte de trimitere", reserved, reserved ? "Număr marcat „în curs de trimitere”" : "Număr deja rezervat de altă trimitere în ultimele 23h");
    if (!reserved) {
      await supabase.from("wa_outbound_queue")
        .update({ status: "sent", last_error: "duplicat: număr deja în curs de trimitere / trimis — nu se retrimite" })
        .eq("id", item.id).eq("status", "sending");
      results.push({ id: item.id, status: "skipped_duplicate_reserved" });
      continue; // claim-ul rămâne: numărul e deja în curs de contactare
    }
    let apiCalled = false;


    try {
      // Conversație (creează sau refolosește)
      let conversationId = item.conversation_id as string | null;
      if (!conversationId) {
        const { data: conv, error: convErr } = await supabase
          .from("wa_conversations")
          .upsert(
            {
              phone_normalized: item.phone_normalized,
              prospect_id: item.prospect_listing_id,
              status: "active",
              assigned_channel: "whatsapp",
              opened_by_template: item.template_name,
            },
            { onConflict: "phone_normalized" },
          )
          .select("id")
          .single();
        if (convErr) throw convErr;
        conversationId = conv.id;
      }

      // Șablonul a fost ales și verificat de politica cozii înainte de
      // contor/rezervare: pasul 1 la prim contact, șablonul propriu la
      // continuări, șablonul dedicat la acord. Niciodată intro.
      const plForTemplate = (item as any).prospect_listings ?? null;
      // `andrei_followup_ro` are 0 variabile: parametrii moșteniți de la
      // mesajul inițial se golesc aici, inclusiv pe rândurile vechi.
      let templateParams = queueTemplateParams(selectedTemplate, item.template_params);
      if (isTakeoverTestTemplate(selectedTemplate)) {
        templateParams = plForTemplate
          ? [...takeoverTestParams({
              zoneParam: twoStepTemplateParams(plForTemplate)[1],
              rooms: plForTemplate.rooms, size: plForTemplate.size, price: plForTemplate.price,
            })]
          : templateParams;
      } else if (selectedTemplate === WA_OWNER_TWO_STEP_TEMPLATE) {
        // Parametrii se recalculează la plecare: tipul anunțului,
        // zona/complexul curat (complexele aprobate, ISHO blocat). Rândurile
        // vechi cu 3 parametri (salut, tip, zonă) pierd salutul, nu tipul/zona.
        templateParams = plForTemplate
          ? [...twoStepTemplateParams(plForTemplate)]
          : templateParams.length === 2
            ? templateParams
            : templateParams.length === 3
              ? [templateParams[1], templateParams[2]]
              : [...twoStepTemplateParams(null)];
      }
      if (isPublishConsentTemplate(selectedTemplate)) {
        const { data: prospect } = item.prospect_listing_id
          ? await supabase
            .from("prospect_listings")
            .select("title, zone, source_url, short_code")
            .eq("id", item.prospect_listing_id)
            .maybeSingle()
          : { data: null };
        templateParams = [consentAnalysisUrl(prospect)];
      }

      apiCalled = true;
      const send = await fetchWithRetry(
        `${supabaseUrl}/functions/v1/wa-andrei-send`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceKey}`,
            "x-internal-secret": internalSecret,
          },
          body: JSON.stringify({
            conversation_id: conversationId,
            // Primul contact folosește șablonul premium aprobat; mesajele de
            // follow-up (sau alte surse cu șablon propriu) își păstrează șablonul,
            // altfel proprietarul ar primi de două ori mesajul de prezentare.
            template_name: selectedTemplate,
            template_language: item.template_language || "ro",
            template_params: templateParams,
            // Eticheta pentru poarta comună și jurnalul de decizii.
            auto_kind: queueDecision.autoKind,
          }),
        },
        // O singură încercare: o reîncercare după timeout poate trimite de două ori.
        { label: "wa-outbound-worker", maxAttempts: 1, timeoutMs: 25_000 },
      );

      const attempts = (item.attempts ?? 0) + 1;

      if (send.ok) {
        await markPhoneSent(supabase, phoneDigits, reserveKind, { queue_id: item.id });
        let waMessageId: string | null = null;
        try {
          waMessageId = JSON.parse(send.body || "{}")?.wa_message_id ?? null;
        } catch { /* ignore */ }

        await supabase
          .from("wa_outbound_queue")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            // Salvăm șablonul efectiv trimis, pentru raportul de eficiență pe șablon.
            template_name: selectedTemplate,
            conversation_id: conversationId,
            wa_message_id: waMessageId,
            last_error: null,
          })
          .eq("id", item.id);


        await supabase.from("communication_logs").insert({
          channel: "whatsapp",
          direction: "outbound",
          source: "wa-outbound-queue",
          to_number: item.phone_normalized,
          prospect_listing_id: item.prospect_listing_id,
          status: "sent",
          outcome: "template_sent",
           metadata: { template: selectedTemplate, attempts },
        });

        // Notifică scenariul Make.com (dacă e configurat webhook-ul).
        // Eșecurile (ex: "Queue is full") se salvează în make_relay_dlq și se reia automat.
        await relayToMake("wa_outbound_sent", {
          queue_id: item.id,
          phone: item.phone_normalized,
          prospect_listing_id: item.prospect_listing_id,
          conversation_id: conversationId,
           template_name: selectedTemplate,
          template_language: item.template_language || "ro",
          wa_message_id: waMessageId,
          queue_source: item.source,
        }, supabase);

        consecutiveFailures = 0;
        if (queueDecision.isFirstContact) {
          automationSentToday = (automationSentToday ?? 0) + 1;
          // Dovada trimiterii șablonului cu butoane, ca înainte prin callback-ul
          // Make (`outreach-status`): anunțul devine `whatsapp_sent`, iar cererea
          // de acord poartă `request_template`, deci un „DA” scris contează ca acord.
          if (item.prospect_listing_id) {
            await supabase.from("prospect_listings")
              .update({ outreach_status: "whatsapp_sent", outreach_status_at: new Date().toISOString(), outreach_error: null })
              .eq("id", item.prospect_listing_id);
            const { data: existingConsent } = await supabase.from("wa_publish_consents")
              .select("id, status").eq("prospect_listing_id", item.prospect_listing_id)
              .order("created_at", { ascending: false }).limit(1).maybeSingle();
            if (!existingConsent) {
              await supabase.from("wa_publish_consents").insert({
                phone_normalized: item.phone_normalized, prospect_listing_id: item.prospect_listing_id,
                status: "requested", requested_at: new Date().toISOString(), source: "whatsapp",
                notes: "outreach_two_step", request_template: isOwnerOutreachTemplate(selectedTemplate) ? selectedTemplate : WA_OWNER_OUTREACH_TEMPLATE,
              });
            } else if (existingConsent.status === "requested") {
              await supabase.from("wa_publish_consents")
                .update({ request_template: isOwnerOutreachTemplate(selectedTemplate) ? selectedTemplate : WA_OWNER_OUTREACH_TEMPLATE, requested_at: new Date().toISOString() })
                .eq("id", existingConsent.id).eq("status", "requested");
            }
          }
        }
        results.push({ id: item.id, status: "sent" });
      } else {
        const err = (send.error ?? `http_${send.status}`).slice(0, 500);
        // Fără răspuns (timeout/rețea) = nu știm dacă a plecat → nu retrimitem automat.
        if (send.status === 0) {
          await supabase.from("wa_outbound_queue")
            .update({ status: "failed", last_error: `fără răspuns de la WhatsApp — posibil trimis, nu se retrimite automat (${err})`.slice(0, 500), conversation_id: conversationId })
            .eq("id", item.id);
          results.push({ id: item.id, status: "failed_uncertain", error: err });
          continue;
        }
        // Meta a respins clar mesajul → nimic nu a plecat, eliberăm rezervarea
        // și claim-ul contorului comun (reîncercarea va conta din nou).
        await releasePhoneSend(supabase, phoneDigits, reserveKind);
        await releaseFirstContactClaim();
        // Eroarea 132001 = șablonul nu exista la Meta; reîncercarea nu ajută.
        const permanent = /132001|does not exist in the translation|Template name does not exist|http_404/i.test(err);
        // Erori recuperabile (rate limit Meta / prea multe cereri): după epuizarea
        // backoff-ului scurt, reîncercăm automat o dată pe oră, de max 3 ori,
        // fără apăsarea manuală a butonului din Admin.
        const recoverable = /130429|131056|http_429|rate.?limit|too many requests/i.test(err);
        const exhausted = permanent || attempts >= MAX_ATTEMPTS;
        const extendedRetry = exhausted && !permanent && recoverable && attempts < MAX_ATTEMPTS + 3;
        // Backoff la nivel de coadă: 5min, 25min; apoi 60min pentru erorile recuperabile.
        const delayMin = extendedRetry ? 60 : attempts === 1 ? 5 : 25;
        await supabase
          .from("wa_outbound_queue")
          .update({
            status: exhausted && !extendedRetry ? "failed" : "pending",
            last_error: extendedRetry ? `${err} (reîncercare automată peste 1h)` : err,
            conversation_id: conversationId,
            scheduled_at: exhausted && !extendedRetry
              ? new Date().toISOString()
              : new Date(Date.now() + delayMin * 60_000).toISOString(),
          })
          .eq("id", item.id);

        results.push({ id: item.id, status: exhausted && !extendedRetry ? "failed" : "retry", error: err });
        if (exhausted && !permanent && !extendedRetry) {
          consecutiveFailures += 1;
          await relayToMake("wa_outbound_failed", {
            queue_id: item.id,
            phone: item.phone_normalized,
            prospect_listing_id: item.prospect_listing_id,
            template_name: item.template_name,
            meta_error: err,
            attempts,
          });
        }
        // Erorile permanente de șablon nu opresc coada, dar NU trebuie să
        // rămână tăcute: le raportăm și alertăm adminii la primul lot.
        if (permanent) {
          permanentFailures += 1;
          await relayToMake("wa_template_invalid", {
            queue_id: item.id,
            phone: item.phone_normalized,
            prospect_listing_id: item.prospect_listing_id,
            template_name: item.template_name,
            meta_error: err,
          });
          if (permanentFailures === 1) {
            try {
              const { data: admins } = await supabase.from("user_roles").select("user_id").eq("role", "admin");
              const rows = (admins ?? []).map((a: { user_id: string }) => ({
                user_id: a.user_id,
                type: "warning",
                title: "Șablon WhatsApp respins de Meta",
                message: `Meta respinge șablonul „${item.template_name}": ${err}. Mesajele cu acest șablon eșuează definitiv — verifică numele și limba în Meta.`,
                action_url: "/admin/whatsapp-queue",
                action_label: "Vezi coada",
              }));
              if (rows.length) await supabase.from("user_notifications").insert(rows);
            } catch (e) {
              console.error("[wa-outbound-worker] template alert failed:", e);
            }
          }
        }
        if (autoPauseEnabled && consecutiveFailures >= maxConsecutiveFailures) {
          await autoPause("consecutive_meta_failures", {
            consecutive_failures: consecutiveFailures,
            threshold: maxConsecutiveFailures,
          });
          break;
        }
      }
    } catch (e) {
      const attempts = (item.attempts ?? 0) + 1;
      const exhausted = attempts >= MAX_ATTEMPTS;
      console.error(`wa-outbound-queue item ${item.id} failed:`, e);
      if (apiCalled) {
        // Eroare după apelul către Meta: nu știm sigur dacă a plecat → fără retrimitere automată.
        await supabase.from("wa_outbound_queue")
          .update({ status: "failed", last_error: `eroare după trimitere — posibil trimis, nu se retrimite automat: ${String(e)}`.slice(0, 500) })
          .eq("id", item.id);
        results.push({ id: item.id, status: "failed_uncertain", error: String(e) });
        continue;
      }
      await releasePhoneSend(supabase, phoneDigits, reserveKind);
      await releaseFirstContactClaim();
      await supabase
        .from("wa_outbound_queue")
        .update({
          status: exhausted ? "failed" : "pending",
          last_error: String(e).slice(0, 500),
          scheduled_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        })
        .eq("id", item.id);
      results.push({ id: item.id, status: exhausted ? "failed" : "retry", error: String(e) });
    }
  }

  await releaseLock();
  return json({ ok: true, processed: results.length, results, make_relay_retry: makeRelayRetry, test_single: testSingle, trace });
});
