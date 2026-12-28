// google-review-request — cererea automată de recenzie Google la check-out
// (pg_cron, de două ori pe zi). Trimite o singură dată per rezervare directă
// confirmată, în ziua check-out-ului sau a doua zi, pe emailul rezervării
// (canalul conversației existente), cu textul exact aprobat de Adrian.
// Fără stimulente, fără selecție: toate rezervările confirmate din fereastră.
//
// Oaspeții OTA (Booking.com/Airbnb prin PMS) nu au date de contact în baza
// site-ului, deci nu sunt acoperiți aici — pentru ei cererea rămâne manuală
// pe canalul platformei.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { sendTeamEmail } from "../_shared/teamEmail.ts";
import {
  GOOGLE_REVIEW_REQUEST_SUBJECT,
  googleReviewRequestHtml,
  reviewWindow,
} from "../_shared/googleReviewRequest.ts";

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
    .select("id, reference, guest_email, check_out")
    .eq("status", "confirmed")
    .gte("check_out", from)
    .lte("check_out", to)
    .is("google_review_request_sent_at", null)
    .limit(100);
  if (error) return json({ error: "booking_requests read failed" }, 500);

  const eligible = (rows ?? []).filter((r) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.guest_email ?? ""));
  if (dryRun) return json({ dry_run: true, window: { from, to }, eligible: eligible.length });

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
        subject: GOOGLE_REVIEW_REQUEST_SUBJECT,
        html: googleReviewRequestHtml(),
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

  return json({ window: { from, to }, eligible: eligible.length, sent, failed });
});
