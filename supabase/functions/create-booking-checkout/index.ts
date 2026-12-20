// create-booking-checkout
// Creates a Stripe Embedded Checkout session for a saved direct booking.
// Adrian confirms the request first (20 Dec 2026): checkout opens only
// after his confirmation and charges his confirmed_total, never the
// automatic estimate or the browser total — no overlaps, no wrong tariff.
// No new secrets: reuses the existing Stripe connector keys via _shared/stripe.ts.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { type StripeEnv, createStripeClient } from "../_shared/stripe.ts";
import { nightsBetween } from "../_shared/directBookingPricing.ts";
import { canOpenCardPayment, confirmedAmountCents, confirmedTotalEur, isPaymentLinkExpired, paymentLinkExpiresAt } from "../_shared/bookingPaymentConfirmation.ts";
import { logAudit } from "../_shared/auditLog.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const requestId = typeof body?.requestId === "string" ? body.requestId : "";
    const reference = typeof body?.reference === "string" ? body.reference : "";
    const returnUrl = typeof body?.returnUrl === "string" ? body.returnUrl : "";
    if (!/^[0-9a-f-]{36}$/i.test(requestId) || !/^RT-[A-Z0-9]{6}$/.test(reference)) {
      return json({ error: "Rezervare invalidă" }, 400);
    }
    // Only our own hosts may receive the Stripe redirect (open-redirect guard,
    // same list as create-contract-checkout).
    const ALLOWED_RETURN_HOSTS = [
      "realtrust.ro",
      "www.realtrust.ro",
      "realtrust-aparthotel.lovable.app",
    ];
    let safeReturnUrl = "";
    try {
      const parsed = new URL(returnUrl);
      const host = parsed.hostname.toLowerCase();
      const allowed =
        parsed.protocol === "https:" &&
        (ALLOWED_RETURN_HOSTS.includes(host) || host === "id-preview--b9975a45-416b-429b-b6fa-9e3d771a5693.lovable.app");
      if (allowed) safeReturnUrl = parsed.toString();
    } catch {
      safeReturnUrl = "";
    }
    if (!safeReturnUrl) return json({ error: "returnUrl invalid" }, 400);
    // Production hosts always pay live; test payments only from the preview.
    const environment: StripeEnv = ALLOWED_RETURN_HOSTS.includes(new URL(safeReturnUrl).hostname.toLowerCase())
      ? "live"
      : "sandbox";

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: booking, error } = await admin
      .from("booking_requests")
      .select("id, reference, status, property_name, property_slug, guest_name, guest_email, guests, check_in, check_out, nights, discount_code, payment_status, paid_at, owner_confirmed_at, confirmed_total")
      .eq("id", requestId)
      .eq("reference", reference)
      .maybeSingle();
    if (error) throw error;
    if (!booking) return json({ error: "Rezervare inexistentă" }, 404);
    // Only a live-paid (confirmed) booking is settled. A sandbox test
    // payment marks payment_status/paid_at without confirming, and must
    // not block the real live checkout afterwards.
    if (booking.paid_at && booking.status === "confirmed") {
      return json({ error: "Rezervarea este deja plătită" }, 409);
    }
    if (!["pending", "contacted", "confirmed"].includes(booking.status)) {
      return json({ error: "Rezervarea nu mai poate fi plătită online" }, 409);
    }
    // Payment link expires 24h after Adrian's confirmation: the nights
    // are released and a new confirmation/link is needed.
    if (isPaymentLinkExpired(booking)) {
      return json({
        error: "Linkul de plată a expirat (valabil 24 de ore de la confirmare), iar nopțile au fost eliberate. Contactați RealTrust pentru o reconfirmare și un link nou.",
      }, 409);
    }
    // Adrian's confirmation first (20 Dec 2026): no confirmation, no payment.
    if (!canOpenCardPayment(booking)) {
      return json({
        error: "Plata cu cardul se deschide după confirmarea rezervării de către RealTrust. Vă trimitem linkul de plată pe e-mail imediat ce confirmăm disponibilitatea și tariful.",
      }, 409);
    }
    if (!booking.property_slug) {
      return json({ error: "Plata online cere un apartament ales" }, 409);
    }

    // Amount = the tariff Adrian confirmed, never the automatic estimate.
    const nights = nightsBetween(booking.check_in, booking.check_out) || Number(booking.nights) || 0;
    const confirmedTotal = confirmedTotalEur(booking);
    const amountCents = confirmedAmountCents(booking);
    if (!confirmedTotal || !amountCents || amountCents < 200) {
      return json({ error: "Tariful confirmat lipsește pentru plata online" }, 409);
    }

    // Align the Stripe session expiry with the payment link, so a
    // checkout opened in time cannot be paid after the nights release.
    // Stripe requires expires_at at least 30 minutes ahead.
    const linkExpiresAt = paymentLinkExpiresAt(booking);
    const sessionExpiresAt = linkExpiresAt
      ? Math.floor(linkExpiresAt.getTime() / 1000)
      : null;
    if (sessionExpiresAt != null && sessionExpiresAt - Math.floor(Date.now() / 1000) < 31 * 60) {
      return json({
        error: "Linkul de plată expiră în mai puțin de 30 de minute. Contactați RealTrust pentru o reconfirmare și un link nou.",
      }, 409);
    }

    const stripe = createStripeClient(environment);
    const session = await stripe.checkout.sessions.create({
      line_items: [{
        price_data: {
          currency: "eur",
          product_data: {
            name: `Rezervare directă ${booking.property_name} (${booking.check_in} → ${booking.check_out})`,
            description: `${nights} nopți, total confirmat de RealTrust${booking.discount_code ? `, cod ${booking.discount_code} inclus` : ""}`,
          },
          unit_amount: amountCents,
        },
        quantity: 1,
      }],
      mode: "payment",
      ui_mode: "embedded_page",
      ...(sessionExpiresAt != null ? { expires_at: sessionExpiresAt } : {}),
      return_url: safeReturnUrl,
      customer_email: booking.guest_email ?? undefined,
      payment_intent_data: {
        description: `Rezervare directă ${booking.reference}`,
        metadata: {
          kind: "direct_booking",
          booking_request_id: booking.id,
          reference: booking.reference,
        },
      },
      metadata: {
        kind: "direct_booking",
        booking_request_id: booking.id,
        reference: booking.reference,
      },
      // Managed Payments OFF: accommodation / onboarding services are not
      // eligible digital goods; with it on, Stripe rejects the session
      // (missing product tax_code — RT-9XD9B8, 19 Dec 2026). RealTrust
      // stays merchant of record and handles VAT itself.
      managed_payments: { enabled: false },
    } as any);

    await admin
      .from("booking_requests")
      .update({
        stripe_session_id: session.id,
        payment_amount_cents: amountCents,
        payment_currency: "eur",
        payment_status: "checkout_created",
        // A live checkout after a sandbox test payment starts unsettled.
        ...(environment === "live" ? { paid_at: null } : {}),
      })
      .eq("id", booking.id);

    await logAudit(admin, {
      action: "booking_checkout_created",
      actor_label: "guest (booking reference)",
      entity_type: "booking_request",
      entity_id: booking.id,
      details: {
        reference: booking.reference,
        environment,
        session_id: session.id,
        amount_cents: amountCents,
        discount_code: booking.discount_code,
        confirmed_total: confirmedTotal,
      },
      severity: "warning",
    });

    return json({ clientSecret: session.client_secret, amountCents, total: confirmedTotal });
  } catch (err) {
    console.error("create-booking-checkout error:", (err as Error)?.message);
    return json({ error: (err as Error)?.message ?? "Eroare internă" }, 500);
  }
});

