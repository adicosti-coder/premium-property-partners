// crm-lead-sync
// Fired by a DB trigger on every INSERT into public.leads.
//
// 1. Normalises the lead (name, phone, email, neighbourhood, UTMs, score) and
//    forwards it to the CRM webhook (Make.com / external CRM) with the initial
//    status "Nou / Necontactat".
// 2. Sends an instant email alert to the team containing a one-click
//    https://wa.me/... link to start the WhatsApp chat with the owner.
// 3. Writes the sync outcome back on the lead row (crm_status / crm_synced_at /
//    crm_sync_error) so the Admin UI can show and retry failures.
//
// Internal-only: authenticated with the vault cron secret or the service role key.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { fetchWithRetry } from "../_shared/fetchRetry.ts";
import { logLeadEvent } from "../_shared/leadEvents.ts";
import { sendTeamEmail } from "../_shared/teamEmail.ts";
import { isCalculatorLeadSource } from "../_shared/calculatorLeadFlow.ts";
import { notificationOutcome } from "../_shared/calculatorNotificationPolicy.ts";
import { leadNotificationState } from "../_shared/leadNotificationPolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-cron-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const escapeHtml = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string)
  );

const SENTINELS = new Set(["-", "0", "pending", "n/a", "PRECALC_NO_PHONE"]);

const digits = (p: string) => (p || "").replace(/[^\d]/g, "");

interface LeadRecord {
  id: string;
  name: string;
  email?: string | null;
  whatsapp_number: string;
  property_type?: string | null;
  property_area?: number | null;
  message?: string | null;
  source?: string | null;
  lead_score?: number | null;
  lead_grade?: string | null;
  calculated_net_profit?: number | null;
  created_at: string;
  simulation_data?: Record<string, unknown> | string | null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey);

  try {
    const payload = await req.json();
    let record: LeadRecord = payload.record ?? payload;
    // Re-sincronizare manuală din Admin: { lead_id, manual: true } → citim lead-ul din DB.
    const isManual = !!payload?.manual && typeof payload?.lead_id === "string";
    if (isManual) {
      const { data: row, error: rowErr } = await admin.from("leads").select("*").eq("id", payload.lead_id).maybeSingle();
      if (rowErr || !row) return json({ error: "Lead inexistent" }, 404);
      record = row as LeadRecord;
    }
    if (!record?.id) return json({ error: "Missing lead record" }, 400);

    const sim = (typeof record.simulation_data === "string"
      ? JSON.parse(record.simulation_data || "{}")
      : record.simulation_data ?? {}) as Record<string, unknown>;

    const leadTag = typeof sim.lead_tag === "string" ? sim.lead_tag.trim().slice(0, 40) : "";
    // Conversația în doi pași preluată automat nu e „Nou / Necontactat”:
    // titlul, îndemnul și starea CRM reflectă pasul 2 / refuzul.
    const notifState2 = leadNotificationState(sim);
    const isCalculatorLead = isCalculatorLeadSource(record.source);

    const str = (v: unknown) =>
      typeof v === "string" && v.trim() ? v.trim().slice(0, 200)
      : typeof v === "number" && Number.isFinite(v) ? String(v) : null;
    // CRM-ul respinge null: câmpurile text lipsă pleacă "" , cele numerice 0.
    const s = (v: unknown) => str(v) ?? "";
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

    const phoneRaw = (record.whatsapp_number || "").trim();
    const phoneValid = !SENTINELS.has(phoneRaw) && digits(phoneRaw).length >= 9;
    const waLink = phoneValid ? `https://wa.me/${digits(phoneRaw)}` : null;

    const utm = {
      utm_source: str(sim.utm_source) ?? str((sim.attribution as Record<string, unknown>)?.utm_source),
      utm_medium: str(sim.utm_medium) ?? str((sim.attribution as Record<string, unknown>)?.utm_medium),
      utm_campaign: str(sim.utm_campaign) ?? str((sim.attribution as Record<string, unknown>)?.utm_campaign),
      utm_term: str(sim.utm_term),
      utm_content: str(sim.utm_content),
      referrer: str(sim.referrer) ?? str(sim.landing_referrer),
      landing_page: str(sim.landing_page),
      gclid: str(sim.gclid),
      fbclid: str(sim.fbclid),
    };

    const crmPayload = {
      event: "new_lead",
      timestamp: new Date().toISOString(),
      status: notifState2.crmStatusLabel,
      status_code: notifState2.crmStatus,
      lead: {
        id: record.id,
        name: s(record.name) || "Client",
        phone: phoneValid ? phoneRaw : "",
        phone_valid: phoneValid,
        whatsapp_link: waLink ?? "",
        email: s(record.email),
        neighbourhood: s(sim.zone_label) || s(sim.zona) || s(sim.zone),
        rooms: s(sim.rooms) || s(sim.camere),
        property_type: s(record.property_type),
        property_area: n(record.property_area),
        message: (record.message ?? "").slice(0, 2000),
        source: s(record.source) || "website",
        lead_score: n(record.lead_score),
        lead_grade: s(record.lead_grade),
        estimated_net_profit: n(record.calculated_net_profit),
        created_at: record.created_at,
      },
      attribution: Object.fromEntries(Object.entries(utm).map(([k, v]) => [k, v ?? ""])),
    };

    // ---- 1. CRM webhook -----------------------------------------------------
    const crmUrl = Deno.env.get("MAKE_ACTIVE_WEBHOOK_URL")
      || Deno.env.get("CRM_WEBHOOK_URL")
      || Deno.env.get("MAKE_WEBHOOK_URL")
      || Deno.env.get("LEAD_WEBHOOK_URL");

    let crmStatus: "synced" | "skipped" | "failed" = "skipped";
    let crmError: string | null = null;

    const isRetry = !!payload?.is_retry;
    const attemptNo = Number((record as { crm_sync_attempts?: number }).crm_sync_attempts ?? 0) + (isRetry ? 1 : 1);

    if (crmUrl && !payload.retry_email) {
      const t0 = Date.now();
      const res = await fetchWithRetry(
        crmUrl,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(crmPayload),
        },
        { label: "crm-lead-sync", maxAttempts: 3 },
      );
      const took = Date.now() - t0;
      const httpStatus = res.status || undefined;
      if (res.ok) {
        crmStatus = "synced";
      } else if (httpStatus === 410 || httpStatus === 404) {
        // Webhook deleted/disabled: retrying can't succeed. The lead is already
        // stored in Lead Manager, so mark as skipped (no retry loop).
        crmStatus = "skipped";
        crmError = `CRM webhook inactiv (HTTP ${httpStatus}) — lead păstrat în Lead Manager`;
      } else {
        crmStatus = "failed";
        const body = (res.body || res.error || "").toString().trim();
        crmError = (httpStatus
          ? `CRM HTTP ${httpStatus}${body ? `: ${body}` : ""}${/queue is full/i.test(body) ? " (coada scenariului Make este plină — pornește/golește scenariul)" : ""}`
          : `CRM eroare de rețea: ${body || "fără răspuns"}`).slice(0, 300);
      }
      await logLeadEvent({
        leadId: record.id,
        type: isRetry ? "crm_webhook_retry" : "crm_webhook",
        status: res.ok ? "success" : "error",
        message: res.ok
          ? `Webhook CRM livrat (HTTP ${res.status || 200})`
          : crmError,
        durationMs: took,
        attempt: attemptNo,
        actor: "crm-lead-sync",
        metadata: { http_status: res.status || null, is_retry: isRetry, manual: isManual },
      }, admin);
    } else if (!payload.retry_email) {
      crmError = "CRM_WEBHOOK_URL not configured";
      await logLeadEvent({
        leadId: record.id,
        type: "crm_webhook",
        status: "warning",
        message: "CRM_WEBHOOK_URL nu este configurat — sincronizare omisă",
        actor: "crm-lead-sync",
      }, admin);
    }

    // ---- 2. Instant team email with the WhatsApp deep link -----------------
    // Sent through the shared helper: verified-sender fallback (info@realtrust.ro
    // while realtrust.ro is not DNS-verified) + persistence in
    // `admin_email_failures` when delivery still fails.
    const teamEmail = Deno.env.get("ADMIN_ALERT_EMAIL") || "info@realtrust.ro";
    let emailSent = false;
    let emailStored = false;

    // ---- Deduplicare: un singur e-mail „Lead nou” per lead (și per număr, 7 zile).
    // Retry-urile CRM și mesajele noi în chat NU mai retrimit e-mailul; excepție:
    // lead-ul devine „hot” după ce notificarea anterioară nu era hot.
    const COOLDOWN_MS = 7 * 24 * 3600_000;
    const { data: notifState } = await admin.from("leads")
      .select("email_notification_sent, email_notification_sent_at, email_notification_grade, lead_grade")
      .eq("id", record.id).maybeSingle();
    let skipEmailReason: string | null = null;
    const becameCritical = notifState?.lead_grade === "hot" && notifState?.email_notification_grade !== "hot";
    if (notifState?.email_notification_sent && !becameCritical && !(isCalculatorLead && payload.retry_email)) {
      skipEmailReason = "already_sent_for_lead";
    } else if (phoneValid && !becameCritical && !isCalculatorLead) {
      const since = new Date(Date.now() - COOLDOWN_MS).toISOString();
      const tail = digits(phoneRaw).slice(-9);
      const { data: recent } = await admin.from("leads")
        .select("id")
        .neq("id", record.id)
        .eq("email_notification_sent", true)
        .gte("email_notification_sent_at", since)
        .ilike("whatsapp_number", `%${tail}`)
        .limit(1);
      if (recent?.length) skipEmailReason = "cooldown_7d_same_phone";
    }
    if (isManual && !payload.retry_email && !skipEmailReason) skipEmailReason = "manual_resync";
    let emailAttempt = 0;
    if (isCalculatorLead && !skipEmailReason) {
      const claim = await admin.rpc("claim_calculator_notification", { p_lead_id: record.id, p_channel: "email", p_retry: payload.retry_email === true });
      emailAttempt = Number(claim.data ?? 0);
      if (claim.error || !emailAttempt) skipEmailReason = "channel_already_claimed";
    }
    if (skipEmailReason) {
      emailStored = true; // nu e eșec — nu declanșa retry din cauza e-mailului
      await logLeadEvent({
        leadId: record.id, type: "team_email", status: "info",
        message: `E-mail „Lead nou” omis (${skipEmailReason}) — conversația e actualizată în Admin`,
        actor: "crm-lead-sync",
      }, admin);
    }

    if (!skipEmailReason) {
      const lastWa = str(sim.last_wa_message) ? String(sim.last_wa_message).slice(0, 2000) : "";
      const rows: Array<[string, string]> = [
        ["Nume", record.name],
        ["Telefon", phoneValid ? phoneRaw : "—"],
        ["Email", record.email || "—"],
        ...(sim.repeat_submission ? [["Cerere", "Calcul nou / Actualizat"] as [string, string]] : []),
        ...(leadTag ? [["Etichetă", leadTag] as [string, string]] : []),
        ["Cartier", crmPayload.lead.neighbourhood || "—"],
        ["Camere", crmPayload.lead.rooms || "—"],
        ...(str(sim.transaction) ? [["Tip tranzacție", s(sim.transaction)] as [string, string]] : []),
        ...(str(sim.budget) ? [["Buget", s(sim.budget)] as [string, string]] : []),
        // Câmpurile din calculatorul unificat (apar doar dacă există în cerere).
        ...(str(sim.service_tag) ? [["Etichetă", s(sim.service_tag)] as [string, string]] : []),
        ...(str(sim.location) && !crmPayload.lead.neighbourhood ? [["Locație", s(sim.location)] as [string, string]] : []),
        ...(str(sim.property_type_label) ? [["Tip proprietate", s(sim.property_type_label)] as [string, string]] : []),
        ...(str(sim.surface_sqm) || record.property_area
          ? [["Suprafață", `${s(sim.surface_sqm) || String(record.property_area)} mp`] as [string, string]] : []),
        ...(str(sim.finish) ? [["Finisaje", s(sim.finish)] as [string, string]] : []),
        ...(typeof sim.parking === "boolean" ? [["Parcare", sim.parking ? "Da" : "Nu"] as [string, string]] : []),
        ...(str(sim.classic_rent) ? [["Chirie clasică estimată", `~${s(sim.classic_rent)} €/lună`] as [string, string]] : []),
        ...(str(sim.realtrust_net_min) && str(sim.realtrust_net_max)
          ? [["Venit net regim hotelier", `${s(sim.realtrust_net_min)} – ${s(sim.realtrust_net_max)} €/lună`] as [string, string]] : []),
        ...(str(sim.nightly_rate) ? [["Tarif / noapte", `${s(sim.nightly_rate)} €`] as [string, string]] : []),
        ...(typeof sim.occupancy === "number" ? [["Ocupare", `${Math.round(sim.occupancy * 100)}%`] as [string, string]] : []),
        // Investiții și widget rapid: cifrele exacte din cererea salvată.
        ...(str(sim.purchase_price) ? [["Preț achiziție", `${s(sim.purchase_price)} €`] as [string, string]] : []),
        ...(str(sim.renovation_cost) ? [["Mobilare / renovare", `${s(sim.renovation_cost)} €`] as [string, string]] : []),
        ...(str(sim.net_yield_pct) ? [["Randament net", `${s(sim.net_yield_pct)}%`] as [string, string]] : []),
        ...(str(sim.profit_10y) ? [["Profit la 10 ani", `${s(sim.profit_10y)} €`] as [string, string]] : []),
        ...(str(sim.estimated_rent) ? [["Chirie estimată", `${s(sim.estimated_rent)} €/lună`] as [string, string]] : []),
        ...(str(sim.monthly_rent) ? [["Chirie lunară introdusă", `${s(sim.monthly_rent)} €`] as [string, string]] : []),
        ...(str(sim.months_rented) ? [["Luni închiriate / an", s(sim.months_rented)] as [string, string]] : []),
        ...(str(sim.annual_net) ? [["Venit net anual", `${s(sim.annual_net)} €`] as [string, string]] : []),
        // Oaspeți: apartament, sejur și comparația direct / Booking.
        ...(str(sim.property_name) ? [["Apartament", s(sim.property_name)] as [string, string]] : []),
        ...(str(sim.nights) ? [["Nopți", s(sim.nights)] as [string, string]] : []),
        ...(str(sim.guests) ? [["Oaspeți", s(sim.guests)] as [string, string]] : []),
        ...(str(sim.direct_total) ? [["Total direct (DIRECT5)", `${s(sim.direct_total)} €`] as [string, string]] : []),
        ...(str(sim.booking_total) ? [["Total Booking.com", `${s(sim.booking_total)} €`] as [string, string]] : []),
        ["Sursă", crmPayload.lead.source || "—"],
        ["Scor", record.lead_score != null ? `${record.lead_score} (${record.lead_grade ?? "-"})` : "—"],
        ["Campanie", utm.utm_campaign || "—"],
        ["utm_source / medium", `${utm.utm_source || "—"} / ${utm.utm_medium || "—"}`],
      ];

      const html = `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px">
          <h2 style="color:#1a365d;margin:0 0 4px">${escapeHtml(notifState2.heading)}</h2>
          <p style="color:#6e7480;margin:0 0 16px">${escapeHtml(notifState2.subline)}</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px">
            ${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#6e7480">${escapeHtml(k)}</td><td style="padding:6px 0;color:#1a365d;font-weight:600">${escapeHtml(v)}</td></tr>`).join("")}
          </table>
          ${lastWa ? `<p style="margin:16px 0 4px;color:#6e7480;font-size:14px">Ultimul mesaj primit:</p>
          <blockquote style="margin:0;padding:10px 14px;background:#f1f5f9;border-left:3px solid #25D366;color:#1a365d;white-space:pre-wrap;font-size:14px">${escapeHtml(lastWa)}</blockquote>` : ""}
          ${waLink
            ? `<p style="margin:20px 0"><a href="${waLink}" style="background:#25D366;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">Deschide chat WhatsApp</a></p>`
            : `<p style="margin:20px 0;color:#b45309">Lead fără telefon valid — contactează pe email.</p>`}
          ${str(sim.service_tag) || str(sim.realtrust_net) || leadTag
            ? `<p style="margin:0 0 16px"><a href="https://realtrust.ro/admin/cereri-randament?lead=${encodeURIComponent(record.id)}" style="color:#1a365d;font-weight:600">Vezi cererea completă din calculator</a></p>` : ""}
          <p style="color:#6e7480;font-size:12px">RealTrust Timișoara · lead ${escapeHtml(record.id)}</p>
        </div>`;

      const tEmail = Date.now();
      const mail = await sendTeamEmail({
        to: teamEmail,
        subject: `${notifState2.handled ? "✅" : "🚨"} ${leadTag ? `${leadTag}: ` : notifState2.subjectPrefix}${record.name} — ${crmPayload.lead.neighbourhood || crmPayload.lead.source || "website"}`,
        html,
        leadId: record.id,
        source: "crm-lead-sync",
        ...(isCalculatorLead ? { idempotencyKey: `calculator-${record.id}-email-${emailAttempt}` } : {}),
      }, admin);
      if (emailAttempt) await admin.rpc("finish_calculator_notification", {
        p_lead_id: record.id, p_channel: "email", p_attempt: emailAttempt,
        p_status: notificationOutcome(mail.status ?? 0, mail.messageId),
        p_error: mail.sent ? null : mail.error ?? "Unknown result", p_message_id: mail.messageId ?? null,
      });
      emailSent = mail.sent;
      emailStored = !!mail.storedFallback;
      if (mail.sent) {
        await admin.from("leads").update({
          email_notification_sent: true,
          email_notification_sent_at: new Date().toISOString(),
          email_notification_grade: notifState?.lead_grade ?? record.lead_grade ?? null,
        }).eq("id", record.id);
      }
      if (!mail.sent && !crmError) crmError = mail.error ?? "team email failed";
      await logLeadEvent({
        leadId: record.id,
        type: "team_email",
        status: mail.sent ? "success" : emailStored ? "warning" : "error",
        message: mail.sent
          ? `Alertă email trimisă către ${teamEmail} (de la ${mail.from})`
          : emailStored
            ? `Emailul a eșuat (${mail.error}) — notificarea a fost salvată în dashboard-ul admin`
            : `Trimiterea emailului către echipă a eșuat: ${mail.error}`,
        durationMs: Date.now() - tEmail,
        actor: "crm-lead-sync",
        metadata: { to: teamEmail, whatsapp_link: waLink, from: mail.from, stored_fallback: emailStored },
      }, admin);
    }


    // ---- 3. Persist outcome (+ retry bookkeeping) ---------------------------
    // A transient failure on either channel (CRM webhook or team email) keeps the
    // row in `failed`, so the `retry-failed-crm-syncs` cron picks it up again
    // with exponential backoff (max 5 attempts).
    const transientFail = crmStatus === "failed" || (!emailSent && !emailStored);
    if (isManual) {
      await admin.from("leads").update({
        crm_sync_status: crmStatus,
        crm_synced_at: crmStatus === "synced" ? new Date().toISOString() : null,
        crm_sync_error: crmError,
        crm_next_retry_at: crmStatus === "failed" ? new Date(Date.now() + 3 * 60_000).toISOString() : null,
        ...(crmStatus === "synced" ? { crm_sync_attempts: 0 } : {}),
      }).eq("id", record.id);
      return json({ ok: crmStatus === "synced", crm: crmStatus, error: crmError });
    }
    const attempts = Number(isRetry ? (record as { crm_sync_attempts?: number }).crm_sync_attempts ?? 0 : 0);

    const update: Record<string, unknown> = {
      crm_sync_status: transientFail ? "failed" : crmStatus,
      crm_synced_at: transientFail ? null : new Date().toISOString(),
      crm_sync_error: crmError,
    };
    if (transientFail) {
      // Backoff handled by the SQL sweep; here we only make sure it is queued.
      update.crm_next_retry_at = new Date(Date.now() + 3 * 60_000).toISOString();
    } else {
      update.crm_next_retry_at = null;
    }
    if (!isRetry) update.crm_status = notifState2.crmStatus;

    await admin.from("leads").update(update).eq("id", record.id);

    return json({
      ok: true,
      crm: crmStatus,
      email_sent: emailSent,
      queued_for_retry: transientFail,
      attempts,
      whatsapp_link: waLink,
    });
  } catch (err) {
    console.error("crm-lead-sync error:", err);
    return json({ error: (err as Error)?.message ?? "unknown" }, 500);
  }
});
