// moderation-digest — one summary e-mail of listings that entered the moderation queue since the
// previous digest (pg_cron, every 3h between 08:00 and 20:00 Europe/Bucharest). Sends nothing when
// empty, except the 08:00 daily queue report (complete new, to contact, old incomplete), which
// goes out once a day while the queue is non-empty. Never messages owners.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { isDailyReportDue, isDigestHour, moderationDigestEmail, MODERATION_DIGEST_SETTING } from "../_shared/moderationDigest.ts";
import { dailyQueueReport, dailyQueueReportText, type ModerationQueueRow } from "../_shared/moderationTriage.ts";
import { dailyPriceDropReport, priceDropsForRows } from "../_shared/crossSourceDedup.ts";
import {
  bucharestDayStartUtc, countPendingLessonProposals, dailyOutreachReportText,
  isOwnerOutreachAutomationEnabled, OWNER_OUTREACH_AUTO_SOURCE, OWNER_OUTREACH_DAILY_CAP,
} from "../_shared/ownerOutreachAutomation.ts";
import { gatherOwnerOutreachRate, outreachRateReportText } from "../_shared/ownerOutreachRate.ts";
import { gatherOwnerFunnel, ownerFunnelReportText } from "../_shared/ownerFunnelReport.ts";
import {
  gatherOwnerReplyCorrectness, ownerReplyCorrectnessText,
  ownerReplyCorrectnessUnavailableText,
} from "../_shared/ownerReplyCorrectness.ts";
import { notifyOwnerTeam } from "../_shared/ownerTeamNotifications.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const QUEUE_REPORT_FIELDS = "id, title, zone, rooms, size, price, contact_phone, phone_normalized, images, is_active, duplicate_of, dismissed_at, agency_marked_at, seller_type, prospect_type, contact_name, tags, lead_score, agency_suspicion_score, outreach_status, scraped_at, created_at, last_seen_at";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const dryRun = body?.dry_run === true;
  const now = new Date();
  if (!dryRun && !isDigestHour(now)) return json({ skipped: "outside_schedule" });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: setting } = await supabase.from("app_settings").select("value").eq("key", MODERATION_DIGEST_SETTING).maybeSingle();
  const since = setting?.value && !Number.isNaN(Date.parse(setting.value)) ? setting.value : null;
  if (!since) return json({ error: "digest watermark missing" }, 500);
  const until = now.toISOString();
  // Raportul zilnic: o singură dată, la 08:00; dry_run îl poate forța pentru verificare.
  const dailyDue = isDailyReportDue(now, since) || (dryRun && body?.daily_report === true);

  const QUEUE = ["to_review", "new"];
  const [{ data: rows, error }, { count }, queue] = await Promise.all([
    supabase.from("prospect_listings").select("source_platform, price, size, zone, phone_normalized, contact_phone")
      .in("lifecycle_status", QUEUE).gt("created_at", since).lte("created_at", until).limit(2000),
    supabase.from("prospect_listings").select("id", { count: "exact", head: true }).in("lifecycle_status", QUEUE),
    dailyDue
      ? supabase.from("prospect_listings").select(QUEUE_REPORT_FIELDS).in("lifecycle_status", QUEUE).limit(2000)
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (error || queue.error) return json({ error: "queue read failed" }, 500);

  const queueRows = (queue.data ?? []) as ModerationQueueRow[];
  // Raportul zilnic pleacă și cu coada goală (pâlnia + motivele salvate);
  // secțiunea cozii spune explicit zero, nu lipsește.
  let dailyReportText = dailyDue
    ? (queueRows.length
      ? dailyQueueReportText(dailyQueueReport(queueRows, now))
      : "Coadă de moderare: 0 anunțuri")
    : null;
  if (dailyReportText) {
    // Semnalul de scădere de preț din istoricul existent, în același raport.
    const since30 = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString();
    const { data: history } = await supabase.from("prospect_price_history")
      .select("listing_id, price, recorded_at").gte("recorded_at", since30).limit(10000);
    if (queueRows.length) {
      const drops = priceDropsForRows(
        queueRows as Array<{ id: string; price?: number | null }>, history ?? [], now);
      dailyReportText = `${dailyReportText}\n${dailyPriceDropReport(drops)}`;
    }
    // Raportul zilnic al mesajelor automate către proprietari (ieri):
    // trimise, răspunsuri, eșuate, în coadă și starea comutatorului.
    const dayStart = bucharestDayStartUtc(now);
    const yesterdayStart = new Date(dayStart.getTime() - 86400000).toISOString();
    const dayStartIso = dayStart.toISOString();
    const [enabled, sentQ, failedQ, queuedQ, repliesQ, consentsQ, declinesQ, lessonsQ] = await Promise.all([
      isOwnerOutreachAutomationEnabled(supabase),
      supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .eq("source", OWNER_OUTREACH_AUTO_SOURCE).in("status", ["sent", "replied"])
        .gte("sent_at", yesterdayStart).lt("sent_at", dayStartIso),
      supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .eq("source", OWNER_OUTREACH_AUTO_SOURCE).eq("status", "failed")
        .gte("updated_at", yesterdayStart).lt("updated_at", dayStartIso),
      supabase.from("wa_outbound_queue").select("id", { count: "exact", head: true })
        .eq("source", OWNER_OUTREACH_AUTO_SOURCE).in("status", ["pending", "sending"]),
      supabase.from("wa_conversations").select("id", { count: "exact", head: true })
        .gte("last_inbound_at", yesterdayStart).lt("last_inbound_at", dayStartIso),
      // Măsurarea preluării: acorduri, refuzuri explicite și lecții pending.
      supabase.from("wa_publish_consents").select("id", { count: "exact", head: true })
        .gte("consented_at", yesterdayStart).lt("consented_at", dayStartIso),
      supabase.from("wa_messages").select("id", { count: "exact", head: true })
        .eq("direction", "inbound").in("content", ["Nu doresc", "Nu", "nu", "NU"])
        .gte("created_at", yesterdayStart).lt("created_at", dayStartIso),
      // Doar lecțiile din auditul conversațiilor (WhatsApp, obiecții, chat
      // site); propunerile „insight” de colectare/Make nu sunt lecții.
      supabase.from("content_improvements").select("proposed_value")
        .eq("kind", "insight").eq("status", "pending").limit(1000),
    ]);
    dailyReportText = `${dailyReportText}\n${dailyOutreachReportText({
      enabled,
      sentYesterday: sentQ.count ?? 0,
      repliesYesterday: repliesQ.count ?? 0,
      consentsYesterday: consentsQ.count ?? 0,
      declinesYesterday: declinesQ.count ?? 0,
      pendingLessons: countPendingLessonProposals(lessonsQ.data),
      failedYesterday: failedQ.count ?? 0,
      queuedNow: queuedQ.count ?? 0,
    })}`;
    // Rata de răspuns pe cohorta ultimelor 14 zile (decizie Adrian, 18 dec
    // 2026): per tip de anunț și per buton, cu pragurile de propunere a
    // capului. Eșecul citirii nu blochează raportul zilnic.
    try {
      const cohortStart = new Date(dayStart.getTime() - 14 * 86400000).toISOString();
      const rate = await gatherOwnerOutreachRate(supabase, cohortStart, dayStartIso);
      dailyReportText = `${dailyReportText}\n${outreachRateReportText(rate, OWNER_OUTREACH_DAILY_CAP)}`;
    } catch (e) {
      console.error("outreach_rate", e);
    }
    // Pâlnia proprietarilor + motivele salvate de respingere/eșec de ieri
    // (24 dec 2026): anulările și eșecurile definitive devin vizibile aici,
    // fără verificare manuală. Eșecul citirii nu blochează raportul zilnic.
    try {
      const funnel = await gatherOwnerFunnel(supabase, yesterdayStart, dayStartIso);
      dailyReportText = `${dailyReportText}\n${ownerFunnelReportText(funnel)}`;
    } catch (e) {
      console.error("owner_funnel", e);
    }
    // Corectitudinea răspunsurilor proprietarilor de ieri (25 dec 2026):
    // corect vs greșit din jurnalul de decizii / starea fluxului / mesaje,
    // blocările gărdei pe motiv și ferestrele expirate fără pasul 2.
    // Eșecul citirii nu blochează raportul; secțiunea o spune explicit.
    try {
      const correctness = await gatherOwnerReplyCorrectness(
        supabase, yesterdayStart, dayStartIso, now);
      dailyReportText = `${dailyReportText}\n${ownerReplyCorrectnessText(correctness)}`;
    } catch (e) {
      console.error("owner_reply_correctness", e);
      dailyReportText = `${dailyReportText}\n${ownerReplyCorrectnessUnavailableText()}`;
    }
  }

  const mail = moderationDigestEmail({ since, until, rows: rows ?? [], queueTotal: count ?? 0, dailyReportText });
  if (!mail) return json({ skipped: "nothing_new", since });
  const { total, complete, incomplete, sources, ...email } = mail;
  const summary = { since, until, total, complete, incomplete, sources, queue_total: count ?? 0, daily_report: !!dailyReportText };
  if (dryRun) return json({ dry_run: true, ...summary, ...(dailyReportText ? { daily_report_text: dailyReportText } : {}) });

  // Compare-and-set on the watermark: a parallel or repeated run cannot send the same window twice.
  const { data: claimed } = await supabase.from("app_settings").update({ value: until, updated_at: until })
    .eq("key", MODERATION_DIGEST_SETTING).eq("value", since).select("key");
  if (!claimed?.length) return json({ skipped: "already_sent" });
  const sent = await notifyOwnerTeam(supabase, email);
  return json({ sent: sent.sent === true, ...summary });
});
