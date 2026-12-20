// Public endpoint for direct booking requests coming from the guest
// apartment pages. Saves the request in `public.booking_requests` (service
// role) and triggers the guest confirmation + admin notification emails.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/securityHeaders.ts";
import { beginIdempotent } from "../_shared/idempotency.ts";
import { checkRateLimit } from "../_shared/rateLimiter.ts";
import { checkTurnstile, turnstileRejection } from "../_shared/turnstileGate.ts";
import { claimsTurnstilePreviewHost, turnstilePreviewBypassAllowed } from "../_shared/turnstilePreview.ts";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { quoteDirectBooking, cleaningFeeFor, discountForDirectCode } from "../_shared/directBookingPricing.ts";
import { isDirectBookableSlug } from "../_shared/directBookingList.ts";

const MAX_NIGHTS = 90;
const MAX_ADVANCE_DAYS = 730;

const str = (value: unknown, max: number): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const phone = (value: unknown): string => {
  if (typeof value !== "string") return "";
  return value.replace(/[^\d+\s()-]/g, "").trim().slice(0, 30);
};

const isEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 255;

const parseDay = (value: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return isNaN(date.getTime()) ? null : date;
};

const reference = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  for (const b of bytes) out += chars[b % chars.length];
  return `RT-${out}`;
};

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = checkRateLimit(`booking-request:${ip}`, { maxRequests: 5, windowMs: 60_000 });
  if (!limit.allowed) {
    return json({ error: "Prea multe cereri. Încearcă din nou în câteva minute." }, 429);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Retry keys are random per submission and scoped to the caller's IP, so a
  // guessed or leaked key can never replay another guest's booking reference.
  const rawKey = (req.headers.get("x-idempotency-key") || "").trim();
  const ipScope = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip))))
    .slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  const idemReq = /^[0-9a-f-]{36}$/i.test(rawKey) ? req : new Request(req.url, { method: req.method, headers: new Headers([...req.headers].filter(([k]) => k.toLowerCase() !== "x-idempotency-key")) });
  const idem = await beginIdempotent(supabase, `submit-booking-request:${ipScope}`, idemReq, corsHeaders);
  if (idem.replay) return idem.replay;

  try {
    const body = await req.json().catch(() => ({}));

    // Honeypot: pretend success without persisting anything.
    if (str(body.honeypot, 100)) {
      const payload = { success: true, reference: reference() };
      await idem.finish(payload);
      return json(payload);
    }

    const guestName = str(body.guestName, 100);
    const guestEmail = str(body.guestEmail, 255).toLowerCase();
    const guestPhone = phone(body.guestPhone);
    const country = str(body.country, 100) || null;
    const message = str(body.message, 1000) || null;
    const propertyName = str(body.propertyName, 200);
    const propertySlug = str(body.propertySlug, 200) || null;
    const discountCode = str(body.discountCode, 40).toUpperCase() || null;
    const source = str(body.source, 60) || "property_detail";
    const checkInRaw = str(body.checkIn, 10);
    const checkOutRaw = str(body.checkOut, 10);

    const guests = Math.min(Math.max(parseInt(String(body.guests ?? "1"), 10) || 1, 1), 30);
    const propertyRefId = Number.isInteger(body.propertyRefId) ? body.propertyRefId : null;
    const clientTotal =
      typeof body.estimatedTotal === "number" && isFinite(body.estimatedTotal) && body.estimatedTotal >= 0
        ? body.estimatedTotal
        : null;

    let utm: Record<string, unknown> | null = null;
    if (body.utm && typeof body.utm === "object") {
      const serialized = JSON.stringify(body.utm);
      if (serialized.length <= 2000) utm = body.utm;
    }

    if (guestName.length < 2) return json({ error: "Nume invalid" }, 400);
    if (!isEmail(guestEmail)) return json({ error: "Email invalid" }, 400);
    if (guestPhone.replace(/\D/g, "").length < 8) return json({ error: "Telefon invalid" }, 400);
    if (!propertyName) return json({ error: "Proprietate lipsă" }, 400);
    // Exited units (NordOne, GREEN FOREST/Denya, Adrian 20 Dec 2026) are
    // refused even from a stale page or a hand-crafted request.
    if (propertySlug && !isDirectBookableSlug(propertySlug)) {
      return json({ error: "Acest apartament nu mai este disponibil pentru rezervare directă. Alege alt apartament." }, 400);
    }

    const checkIn = parseDay(checkInRaw);
    const checkOut = parseDay(checkOutRaw);
    if (!checkIn) return json({ error: "Data de check-in este invalidă" }, 400);
    if (!checkOut) return json({ error: "Data de check-out este invalidă" }, 400);

    const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / 86_400_000);
    if (nights < 1) return json({ error: "Check-out trebuie să fie după check-in" }, 400);
    if (nights > MAX_NIGHTS) return json({ error: `Sejur prea lung (max ${MAX_NIGHTS} nopți)` }, 400);

    const todayUtc = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
    if (checkIn.getTime() < todayUtc.getTime()) {
      return json({ error: "Data de check-in este în trecut" }, 400);
    }
    if (checkIn.getTime() - todayUtc.getTime() > MAX_ADVANCE_DAYS * 86_400_000) {
      return json({ error: "Data de check-in este prea îndepărtată" }, 400);
    }

    // --- Server-side price: ONE source = properties.base_price_per_night by slug.
    // The client total is never stored as-is; it is only compared for logging.
    let estimatedTotal: number | null = null;
    if (propertySlug) {
      const { data: prop } = await supabase
        .from("properties")
        .select("base_price_per_night, rooms, bedrooms, property_subtype, name")
        .eq("slug", propertySlug)
        .maybeSingle();
      const rate = Number(prop?.base_price_per_night);
      // DIRECT5 is canonical in directBookingPricing (Adrian, 19 Dec 2026):
      // applied in the total even if the discount_codes row drifts.
      let discount: { type: string; value: number } | null = discountForDirectCode(discountCode);
      if (!discount && discountCode) {
        const { data: dc } = await supabase
          .from("discount_codes")
          .select("discount_type, discount_value, valid_from, valid_until, max_uses, current_uses, min_booking_nights")
          .eq("code", discountCode)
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
      const quote = rate > 0 ? quoteDirectBooking(rate, nights, discount, cleaningFeeFor(prop, guests)) : null;
      estimatedTotal = quote ? quote.total : null;
      if (quote && clientTotal != null && Math.abs(clientTotal - quote.total) > 1) {
        console.warn("booking total mismatch: client", clientTotal, "server", quote.total);
      }
    }

    // --- Turnstile (fail-closed: no verified check, no saved request and no e-mail) ---
    // Sole exception (Adrian, 19 Dec 2026): the widget cannot connect on the
    // Lovable id-preview host, so the sandbox test there replaces it with a
    // verified admin session (JWT + admin role). A forged preview Origin
    // alone never bypasses; production hosts always pass Turnstile.
    const captcha = await checkTurnstile(body.captchaToken, Deno.env.get("TURNSTILE_SECRET_KEY"));
    let previewAdminBypass = false;
    if (captcha !== "ok" && claimsTurnstilePreviewHost(req.headers.get("origin"), req.headers.get("referer"))) {
      const admin = await requireAdmin(req, corsHeaders);
      previewAdminBypass = turnstilePreviewBypassAllowed({
        origin: req.headers.get("origin"),
        referer: req.headers.get("referer"),
        adminVerified: admin.ok,
      });
      if (previewAdminBypass) console.warn("booking request accepted via preview admin session (sandbox test)");
    }
    if (captcha !== "ok" && !previewAdminBypass) {
      const rejection = turnstileRejection(captcha);
      return json({ error: captcha === "unavailable" ? "Verificarea anti-spam nu este disponibilă. Încearcă din nou." : "Verificarea anti-spam a eșuat" , code: rejection.error }, rejection.status);
    }

    // --- Occupied nights: refuse a request overlapping a confirmed stay.
    // Runs only AFTER the anti-robot check: bookings are admin-only records, so
    // an unverified caller must never learn which nights are taken.
    if (propertyRefId != null) {
      const { data: overlap } = await supabase
        .from("bookings")
        .select("id")
        .eq("property_id", propertyRefId)
        .neq("status", "cancelled")
        .lt("check_in", checkOutRaw)
        .gt("check_out", checkInRaw)
        .limit(1);
      if (overlap && overlap.length) {
        return json({ error: "Unele nopți din această perioadă sunt deja ocupate. Alege alte date." }, 409);
      }
    }

    // --- Persist the request (unique reference, retry on collision) ---
    let saved: { id: string; reference: string } | null = null;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      const ref = reference();
      const { data, error } = await supabase
        .from("booking_requests")
        .insert({
          reference: ref,
          property_name: propertyName,
          property_slug: propertySlug,
          property_ref_id: propertyRefId,
          guest_name: guestName,
          guest_email: guestEmail,
          guest_phone: guestPhone,
          country,
          guests,
          check_in: checkInRaw,
          check_out: checkOutRaw,
          nights,
          message,
          discount_code: discountCode,
          estimated_total: estimatedTotal,
          source,
          utm,
        })
        .select("id, reference")
        .single();

      if (error) {
        lastError = error;
        if (error.code !== "23505") break;
        continue;
      }
      saved = data;
    }

    if (!saved) {
      console.error("booking_requests insert failed:", lastError);
      return json({ error: "Nu am putut salva cererea. Încearcă din nou." }, 500);
    }

    // --- Notifications (guest confirmation + admin alert) ---
    let adminEmailSent = false;
    let guestEmailSent = false;
    try {
      const { data: notifyData, error: notifyError } = await supabase.functions.invoke(
        "send-booking-notification",
        {
          headers: { "x-webhook-secret": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "" },
          body: {
            guestName,
            guestEmail,
            guestPhone,
            checkIn: checkInRaw,
            checkOut: checkOutRaw,
            guests: String(guests),
            country: country || "",
            message: message || undefined,
            propertyName,
            propertySlug: propertySlug || undefined,
          },
        },
      );
      if (notifyError) throw notifyError;
      adminEmailSent = notifyData?.adminEmailSent === true;
      guestEmailSent = notifyData?.guestEmailSent === true;
    } catch (notifyErr) {
      console.error("send-booking-notification failed:", notifyErr);
    }

    // In-app admin notification — canalul care funcționează chiar dacă Resend
    // refuză trimiterea (domeniu neverificat). Non-fatal.
    try {
      const { data: admins } = await supabase
        .from("user_roles")
        .select("user_id")
        .in("role", ["admin", "super_admin"]);
      const unique = Array.from(new Set((admins || []).map((a: { user_id: string }) => a.user_id)));
      if (unique.length) {
        await supabase.from("user_notifications").insert(
          unique.map((user_id) => ({
            user_id,
            title: `Cerere rezervare nouă — ${propertyName}`,
            message: `${guestName} · ${checkInRaw} → ${checkOutRaw} (${nights} nopți, ${guests} oaspeți) · ref ${saved!.reference}`,
            type: "info",
            action_url: "/admin?tab=booking-requests#cereri-rezervare",
            action_label: "Vezi cererea",
          })),
        );
      }
    } catch (notifyErr) {
      console.warn("admin in-app notification failed (non-fatal):", (notifyErr as Error)?.message);
    }

    // Optional outbound webhook (Make/Zapier) — util când e-mailul e blocat.
    const bookingWebhook = Deno.env.get("BOOKING_WEBHOOK_URL");
    if (bookingWebhook) {
      try {
        await fetch(bookingWebhook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reference: saved.reference,
            propertyName,
            propertySlug,
            guestName,
            guestEmail,
            guestPhone,
            checkIn: checkInRaw,
            checkOut: checkOutRaw,
            nights,
            guests,
            estimatedTotal,
            source,
          }),
        });
      } catch (hookErr) {
        console.warn("booking webhook failed (non-fatal):", (hookErr as Error)?.message);
      }
    }

    await supabase
      .from("booking_requests")
      .update({
        admin_email_sent: adminEmailSent,
        guest_email_sent: guestEmailSent,
        notified_at: adminEmailSent || guestEmailSent ? new Date().toISOString() : null,
      })
      .eq("id", saved.id);


    const payload = {
      success: true,
      requestId: saved.id,
      reference: saved.reference,
      nights,
      estimatedTotal,
      emailSent: guestEmailSent,
    };
    await idem.finish(payload);
    return json(payload);
  } catch (err) {
    console.error("submit-booking-request error:", err);
    if (idem.key) {
      try {
        await supabase
          .from("request_idempotency")
          .delete()
          .eq("scope", `submit-booking-request:${ipScope}`)
          .eq("key", idem.key);
      } catch { /* best effort */ }
    }
    return json({ error: "Eroare internă" }, 500);
  }
};

serve(handler);
