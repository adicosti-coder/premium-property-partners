// create-booking-checkout
// Creates a Stripe Embedded Checkout session for a saved direct booking
// (Adrian, 19 Dec 2026: card payment, DIRECT5 in the total). The amount is
// recomputed here from properties.base_price_per_night via the shared quote
// — the browser total is never charged. No new secrets: reuses the existing
// Stripe connector keys via _shared/stripe.ts.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { type StripeEnv, createStripeClient } from "../_shared/stripe.ts";
import { quoteDirectBooking, cleaningFeeFor, discountForDirectCode, paymentAmountCents, nightsBetween } from "../_shared/directBookingPricing.ts";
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
      .select("id, reference, status, property_name, property_slug, guest_name, guest_email, guests, check_in, check_out, nights, discount_code, payment_status, paid_at")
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
    if (!["pending", "contacted"].includes(booking.status)) {
      return json({ error: "Rezervarea nu mai poate fi plătită online" }, 409);
    }
    if (!booking.property_slug) {
      return json({ error: "Plata online cere un apartament ales" }, 409);
    }

    // Server-side amount: same quote as the page, DIRECT5 included.
    const { data: prop } = await admin
      .from("properties")
      .select("base_price_per_night, rooms, bedrooms, property_subtype, name")
      .eq("slug", booking.property_slug)
      .maybeSingle();
    const rate = Number(prop?.base_price_per_night);
    const nights = nightsBetween(booking.check_in, booking.check_out) || Number(booking.nights) || 0;
    let discount = discountForDirectCode(booking.discount_code);
    if (!discount && booking.discount_code) {
      const { data: dc } = await admin
        .from("discount_codes")
        .select("discount_type, discount_value, valid_from, valid_until, max_uses, current_uses, min_booking_nights")
        .eq("code", booking.discount_code)
        .eq("is_active", true)
        .maybeSingle();
      const now = Date.now();
      if (
        dc &&
        (!dc.valid_from || Date.parse(dc.valid_from) <= now) &&
        (!dc.valid_until || Date.parse(dc.valid_until) >= now) &&
        (dc.max_uses == null || dc.current_uses < dc.max_uses) &&
        nights >= (dc.min_booking_nights ?? 0)
      ) {
        discount = { type: dc.discount_type, value: Number(dc.discount_value) };
      }
    }
    const quote = rate > 0
      ? quoteDirectBooking(rate, nights, discount, cleaningFeeFor(prop, booking.guests))
      : null;
    const amountCents = paymentAmountCents(quote);
    if (!quote || !amountCents || amountCents < 200) {
      return json({ error: "Prețul final nu poate fi calculat pentru plata online" }, 409);
    }

    const stripe = createStripeClient(environment);
    const session = await stripe.checkout.sessions.create({
      line_items: [{
        price_data: {
          currency: "eur",
          product_data: {
            name: `Rezervare directă ${booking.property_name} (${booking.check_in} → ${booking.check_out})`,
            description: quote.discount > 0
              ? `${nights} nopți, reducere ${booking.discount_code} −€${quote.discount}, taxă de curățenie €${quote.cleaningFee}`
              : `${nights} nopți, taxă de curățenie €${quote.cleaningFee}`,
          },
          unit_amount: amountCents,
        },
        quantity: 1,
      }],
      mode: "payment",
      ui_mode: "embedded_page",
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
        estimated_total: quote.total,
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
        discount_eur: quote.discount,
      },
      severity: "warning",
    });

    return json({ clientSecret: session.client_secret, amountCents, total: quote.total });
  } catch (err) {
    console.error("create-booking-checkout error:", (err as Error)?.message);
    return json({ error: (err as Error)?.message ?? "Eroare internă" }, 500);
  }
});

