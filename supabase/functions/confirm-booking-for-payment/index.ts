// confirm-booking-for-payment
// Adrian confirms a direct booking request BEFORE any card payment
// (Adrian, 20 Dec 2026): he checks availability (no overlaps) and the
// tariff, confirms the exact total, and only then does the guest receive
// the card-payment link. create-booking-checkout refuses unconfirmed
// requests and charges confirmed_total, never the automatic estimate.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { sendTeamEmail } from "../_shared/teamEmail.ts";
import { logAudit } from "../_shared/auditLog.ts";
import { holdsNightsForPayment, paymentLinkExpiresAt, validateConfirmedTotal } from "../_shared/bookingPaymentConfirmation.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const escapeHtml = (text: unknown): string =>
  String(text ?? "").replace(/[&<>"']/g, (m) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m] as string));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const adminAuth = await requireAdmin(req, corsHeaders);
  if (!adminAuth.ok) return adminAuth.response!;

  try {
    const body = await req.json().catch(() => ({}));
    const requestId = typeof body?.requestId === "string" ? body.requestId : "";
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
      return json({ error: "Cerere invalidă" }, 400);
    }
    const confirmedTotal = validateConfirmedTotal(body?.confirmedTotal);
    if (confirmedTotal == null) {
      return json({ error: "Tariful confirmat trebuie să fie între 2 și 100.000 €" }, 400);
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: booking, error } = await admin
      .from("booking_requests")
      .select("id, reference, status, property_name, property_slug, property_ref_id, guest_name, guest_email, guests, check_in, check_out, nights, estimated_total, paid_at")
      .eq("id", requestId)
      .maybeSingle();
    if (error) throw error;
    if (!booking) return json({ error: "Cerere inexistentă" }, 404);
    if (booking.status === "cancelled" || booking.status === "declined") {
      return json({ error: "Cererea este anulată/refuzată și nu poate fi confirmată pentru plată" }, 409);
    }
    if (booking.paid_at && booking.status === "confirmed") {
      return json({ error: "Rezervarea este deja plătită" }, 409);
    }
    if (!booking.property_slug) {
      return json({ error: "Plata online cere un apartament ales" }, 409);
    }

    // No overlaps: a confirmed stay in `bookings` on the same unit, or
    // another request Adrian already confirmed for payment on the same
    // apartment and nights, blocks this confirmation.
    if (booking.property_ref_id != null) {
      const { data: overlap } = await admin
        .from("bookings")
        .select("id")
        .eq("property_id", booking.property_ref_id)
        .neq("status", "cancelled")
        .lt("check_in", booking.check_out)
        .gt("check_out", booking.check_in)
        .limit(1);
      if (overlap && overlap.length) {
        return json({ error: "Perioada se suprapune cu o rezervare confirmată în sistem. Verifică înainte de confirmare." }, 409);
      }
    }
    const { data: confirmedOverlap } = await admin
      .from("booking_requests")
      .select("id, reference, status, owner_confirmed_at, confirmed_total, paid_at")
      .eq("property_slug", booking.property_slug)
      .neq("id", booking.id)
      .not("owner_confirmed_at", "is", null)
      .not("status", "in", "(cancelled,declined)")
      .lt("check_in", booking.check_out)
      .gt("check_out", booking.check_in)
      .limit(20);
    // Expired unpaid links release their nights: only a request whose
    // payment link is still valid (or already live-paid) blocks.
    const holder = (confirmedOverlap ?? []).find((row) => holdsNightsForPayment(row));
    if (holder) {
      return json({
        error: `Perioada se suprapune cu cererea ${holder.reference}, deja confirmată pentru plată. Anulează întâi una dintre ele.`,
      }, 409);
    }

    const now = new Date().toISOString();
    const { error: updateError } = await admin
      .from("booking_requests")
      .update({
        owner_confirmed_at: now,
        owner_confirmed_by: adminAuth.userId ?? null,
        confirmed_total: confirmedTotal,
        status: booking.status === "pending" ? "contacted" : booking.status,
      })
      .eq("id", booking.id);
    if (updateError) throw updateError;

    const paymentUrl =
      `https://realtrust.ro/rezervare?plata=deschisa&id=${booking.id}&ref=${booking.reference}`;
    const totalRo = confirmedTotal.toLocaleString("ro-RO", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const expiresAt = paymentLinkExpiresAt({ status: booking.status, owner_confirmed_at: now, confirmed_total: confirmedTotal, paid_at: booking.paid_at });
    const expiresRo = expiresAt
      ? new Intl.DateTimeFormat("ro-RO", {
          timeZone: "Europe/Bucharest",
          day: "2-digit", month: "2-digit", year: "numeric",
          hour: "2-digit", minute: "2-digit",
        }).format(expiresAt)
      : "";

    // Guest e-mail with the payment link — only now, after confirmation.
    const email = await sendTeamEmail(
      {
        to: booking.guest_email,
        subject: `Rezervare confirmată — plata cu cardul ${booking.reference} | RealTrust`,
        html: `<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px;background:#f4f1eb;font-family:'Segoe UI',Helvetica,Arial,sans-serif">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="padding:28px 32px">
<h1 style="margin:0 0 12px;font-size:20px;color:#2d2a26">Rezervarea dumneavoastră este confirmată</h1>
<p style="margin:0 0 12px;font-size:14px;color:#6b6560;line-height:1.6">
Bună, ${escapeHtml(booking.guest_name)}! Am verificat disponibilitatea pentru
<strong>${escapeHtml(booking.property_name)}</strong>, ${escapeHtml(booking.check_in)} → ${escapeHtml(booking.check_out)}
(${escapeHtml(booking.nights ?? "")} nopți, ${escapeHtml(booking.guests ?? 1)} oaspeți), referința ${escapeHtml(booking.reference)}.
</p>
<p style="margin:0 0 20px;font-size:14px;color:#6b6560;line-height:1.6">
Totalul confirmat este <strong>${totalRo} €</strong>. Plata cu cardul se face de la linkul de mai jos;
rezervarea rămâne confirmată după plata reușită. Linkul de plată este valabil 24 de ore,
până la ${expiresRo} (ora României); după expirare nopțile se eliberează și este nevoie de o reconfirmare.
</p>
<p style="margin:0 0 20px"><a href="${paymentUrl}" style="display:inline-block;background:#2d2a26;color:#e8d5a3;padding:14px 32px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:700">Plătește cu cardul — ${totalRo} €</a></p>
<p style="margin:0;font-size:12px;color:#8a7d6b">RealTrust &amp; ApArt Hotel, Timișoara • info@realtrust.ro</p>
</td></tr></table></body></html>`,
        source: "booking-confirmed-payment-link",
        idempotencyKey: `booking-confirmed-${booking.id}-${confirmedTotal}-${now}`,
      },
      admin,
    );

    if (email.sent) {
      await admin
        .from("booking_requests")
        .update({ payment_link_sent_at: new Date().toISOString() })
        .eq("id", booking.id);
    }

    await logAudit(admin, {
      action: "booking_confirmed_for_payment",
      actor_user_id: adminAuth.userId ?? null,
      entity_type: "booking_request",
      entity_id: booking.id,
      details: {
        reference: booking.reference,
        confirmed_total: confirmedTotal,
        estimated_total: booking.estimated_total,
        email_sent: email.sent,
        payment_link_expires_at: expiresAt?.toISOString() ?? null,
      },
      severity: "warning",
    });

    return json({
      success: true,
      reference: booking.reference,
      confirmedTotal,
      emailSent: email.sent,
      paymentUrl,
      paymentLinkExpiresAt: expiresAt?.toISOString() ?? null,
    });
  } catch (err) {
    console.error("confirm-booking-for-payment error:", (err as Error)?.message);
    return json({ error: (err as Error)?.message ?? "Eroare internă" }, 500);
  }
});
