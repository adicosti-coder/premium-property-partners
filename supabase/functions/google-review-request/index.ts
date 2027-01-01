// google-review-request — cererea automată de recenzie Google la check-out
// (pg_cron, de două ori pe zi). Trimite o singură dată per rezervare directă
// confirmată, în ziua check-out-ului sau a doua zi, pe emailul rezervării
// (canalul conversației existente), cu textul exact aprobat de Adrian.
// Fără stimulente, fără selecție: toate rezervările confirmate din fereastră.
//
// Surse: booking_requests (site, direct) și pms_departures (plecări
// sincronizate din Pynbooking, marcate eligibile la sincronizare: direct
// sau Booking cu email personal real din check-in; aliasul
// @guest.booking.com respins, Airbnb/Expedia/necunoscut blocate —
// filtrarea e în pynbookingDepartures.ts, reverificată aici).
// Momentul: direct în ziua check-out-ului, Booking a doua zi (check-out
// ieri), ca să nu se suprapună cu cererea Booking din seara plecării.
// Lista de suprimare (google_review_suppression, opoziție STOP) e
// respectată înainte de orice trimitere, pe ambele rute.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { sendTeamEmail } from "../_shared/teamEmail.ts";
import {
  googleReviewRequestHtml,
  googleReviewTemplate,
  reviewWindow,
} from "../_shared/googleReviewRequest.ts";
import {
  googleReviewDelayDays,
  isGoogleReviewEligible,
} from "../_shared/pynbookingDepartures.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireInternalOrAdmin(req, corsHeaders);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const dryRun = body?.dry_run === true;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const { from, to } = reviewWindow(new Date());
  const { data: rows, error } = await supabase
    .from("booking_requests")
    .select("id, reference, guest_email, check_out, country, google_review_request_sent_at")
    .eq("status", "confirmed")
    .gte("check_out", from)
    .lte("check_out", to)
    .limit(100);
  if (error) return json({ error: "booking_requests read failed" }, 500);

  // Lista de suprimare: adresele care s-au opus (STOP) nu primesc nimic.
  const { data: suppressedRows, error: suppressionError } = await supabase
    .from("google_review_suppression")
    .select("email")
    .limit(1000);
  if (suppressionError) return json({ error: "suppression read failed" }, 500);
  const suppressed = new Set(
    (suppressedRows ?? []).map((r) => (r.email ?? "").trim().toLowerCase()),
  );
  const isSuppressed = (email: string | null | undefined) =>
    suppressed.has((email ?? "").trim().toLowerCase());

  const eligible = (rows ?? []).filter(
    (r) =>
      !r.google_review_request_sent_at &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.guest_email ?? "") &&
      !isSuppressed(r.guest_email),
  );

  // Plecări PMS eligibile (direct sau Booking cu email personal, marcate
  // la sincronizare; Booking doar cu check-out ieri = trimitere a doua zi).
  // Deduplicare: o rezervare directă de pe site apare și în PMS — același
  // email + același check-out în booking_requests înseamnă că cererea
  // pleacă (sau a plecat) pe ruta site-ului, nu a doua oară de aici.
  const siteKeys = new Set(
    (rows ?? []).map((r) => `${(r.guest_email ?? "").trim().toLowerCase()}|${r.check_out}`),
  );
  const { data: pmsRows, error: pmsError } = await supabase
    .from("pms_departures")
    .select("id, pynbooking_reservation_id, source, guest_email, check_out, guest_country, guest_language")
    .eq("google_review_eligible", true)
    .gte("check_out", from)
    .lte("check_out", to)
    .is("google_review_request_sent_at", null)
    .limit(100);
  if (pmsError) return json({ error: "pms_departures read failed" }, 500);

  const pmsEligible = (pmsRows ?? []).filter((r) => {
    if (!isGoogleReviewEligible(r.source, r.guest_email)) return false;
    if (isSuppressed(r.guest_email)) return false;
    // Booking: doar a doua zi după check-out (check-out = ieri = from).
    // Direct: ziua plecării sau a doua zi, ca până acum.
    if (googleReviewDelayDays(r.source) === 1 && r.check_out !== from) return false;
    return !siteKeys.has(`${(r.guest_email ?? "").trim().toLowerCase()}|${r.check_out}`);
  });

  if (dryRun) {
    return json({
      dry_run: true,
      window: { from, to },
      eligible: eligible.length,
      pms_eligible: pmsEligible.length,
    });
  }

  let sent = 0;
  let failed = 0;
  for (const row of eligible) {
    // Revendicare atomică: o rulare paralelă sau repetată nu poate trimite
    // a doua oară pentru aceeași rezervare.
    const claimedAt = new Date().toISOString();
    const { data: claimed } = await supabase
      .from("booking_requests")
      .update({ google_review_request_sent_at: claimedAt })
      .eq("id", row.id)
      .is("google_review_request_sent_at", null)
      .select("id");
    if (!claimed?.length) continue;

    const result = await sendTeamEmail(
      {
        to: row.guest_email,
        subject: googleReviewTemplate(null, row.country).subject,
        html: googleReviewRequestHtml(null, row.country),
        source: "google-review-request",
        idempotencyKey: `google-review-${row.id}`,
      },
      supabase,
    );
    if (result.sent) {
      sent++;
    } else {
      failed++;
      // Eliberăm revendicarea ca rularea următoare din fereastră să reîncerce;
      // eșecul rămâne vizibil în admin_email_failures prin sendTeamEmail.
      await supabase
        .from("booking_requests")
        .update({ google_review_request_sent_at: null })
        .eq("id", row.id)
        .eq("google_review_request_sent_at", claimedAt);
    }
  }

  let pmsSent = 0;
  let pmsFailed = 0;
  for (const row of pmsEligible) {
    // Aceeași revendicare atomică, pe rândul plecării din PMS.
    const claimedAt = new Date().toISOString();
    const { data: claimed } = await supabase
      .from("pms_departures")
      .update({ google_review_request_sent_at: claimedAt })
      .eq("id", row.id)
      .is("google_review_request_sent_at", null)
      .select("id");
    if (!claimed?.length) continue;

    const result = await sendTeamEmail(
      {
        to: row.guest_email,
        subject: googleReviewTemplate(row.guest_language, row.guest_country).subject,
        html: googleReviewRequestHtml(row.guest_language, row.guest_country),
        source: "google-review-request",
        idempotencyKey: `google-review-pms-${row.pynbooking_reservation_id}`,
      },
      supabase,
    );
    if (result.sent) {
      pmsSent++;
    } else {
      pmsFailed++;
      await supabase
        .from("pms_departures")
        .update({ google_review_request_sent_at: null })
        .eq("id", row.id)
        .eq("google_review_request_sent_at", claimedAt);
    }
  }

  return json({
    window: { from, to },
    eligible: eligible.length,
    sent,
    failed,
    pms_eligible: pmsEligible.length,
    pms_sent: pmsSent,
    pms_failed: pmsFailed,
  });
});
