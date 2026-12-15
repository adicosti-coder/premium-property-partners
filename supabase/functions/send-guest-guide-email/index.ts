import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from "../_shared/rateLimiter.ts";
import { consumeGuestGuideEmail } from "../_shared/guestGuideGrant.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const ip = getClientIp(req);
    const ipLimit = checkRateLimit(`guest-guide:ip:${ip}`, { maxRequests: 3, windowMs: 60_000 });
    if (!ipLimit.allowed) return rateLimitExceededResponse(ipLimit.resetAt, corsHeaders);

    const { email, language } = await req.json();

    if (typeof email !== "string" || email.length > 254 || !EMAIL_RE.test(email.trim())) {
      return new Response(
        JSON.stringify({ error: "Valid email is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const normalizedEmail = email.trim().toLowerCase();

    const emailLimit = checkRateLimit(`guest-guide:email:${normalizedEmail}`, { maxRequests: 2, windowMs: 3_600_000 });
    if (!emailLimit.allowed) return rateLimitExceededResponse(emailLimit.resetAt, corsHeaders);

    // Only an address whose guide request just passed the anti-robot check gets the email (one per request).
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    if (!(await consumeGuestGuideEmail(admin, normalizedEmail))) {
      return new Response(
        JSON.stringify({ error: "verification_required" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      console.error("RESEND_API_KEY not configured");
      return new Response(
        JSON.stringify({ error: "Email service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const isRo = language === "ro";
    const guideUrl = `https://www.realtrust.ro/blog/ghid-turistic-timisoara-atractii-activitati${isRo ? "" : "?lang=en"}`;
    const siteUrl = "https://www.realtrust.ro";

    const subject = isRo
      ? "🗺️ Ghidul Tău Turistic Timișoara — RealTrust ApArt Hotel"
      : "🗺️ Your Timișoara Tourist Guide — RealTrust ApArt Hotel";

    const html = `
<!DOCTYPE html>
<html lang="${isRo ? "ro" : "en"}">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:'Segoe UI',Roboto,Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:40px 24px;">
    
    <!-- Header -->
    <div style="text-align:center;margin-bottom:32px;">
      <div style="display:inline-block;padding:9px 20px;background:#102a43;border:1px solid #d4af37;border-radius:50px;color:#f3df9a;font-size:13px;font-weight:700;letter-spacing:1px;">
        ${isRo ? "GHID LOCAL TIMIȘOARA · GRATUIT" : "TIMIȘOARA LOCAL GUIDE · FREE"}
      </div>
    </div>

    <!-- Main Card -->
    <div style="background:#faf7ef;border:1px solid #e5d9b8;border-radius:16px;padding:32px;margin-bottom:24px;">
      <h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:28px;color:#102a43;">
        ${isRo ? "Timișoara te așteaptă" : "Timișoara is waiting for you"}
      </h1>
      <p style="margin:0 0 20px;font-size:16px;color:#374151;line-height:1.6;">
        ${isRo
          ? "Ghidul tău include trasee realiste de 2–4 zile, recomandări de restaurante și cafenele, transport de la aeroport și sfaturi practice verificate. Salvează acest email pentru a avea linkul la îndemână în timpul vizitei."
          : "Your guide includes realistic 2–4 day itineraries, restaurant and café recommendations, airport transport and verified practical tips. Keep this email handy throughout your visit."
        }
      </p>
      
      <!-- CTA Button -->
      <div style="text-align:center;margin:28px 0;">
        <a href="${guideUrl}" style="display:inline-block;padding:16px 40px;background:#9b7718;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:12px;letter-spacing:0.3px;">
          ${isRo ? "Deschide ghidul complet" : "Open the full guide"}
        </a>
      </div>
    </div>

    <!-- Highlights -->
    <div style="margin-bottom:24px;">
      <h2 style="font-size:18px;color:#1f2937;margin:0 0 16px;">
        ${isRo ? "Ce vei descoperi:" : "What you'll discover:"}
      </h2>
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:8px 12px;background:#f9fafb;border-radius:8px;margin-bottom:8px;">
            <span style="font-size:20px;">🏛️</span>
            <span style="font-size:14px;color:#374151;margin-left:8px;">
              ${isRo ? "Trasee pentru 2, 3 sau 4 zile" : "Itineraries for 2, 3 or 4 days"}
            </span>
          </td>
        </tr>
        <tr><td style="padding:4px;"></td></tr>
        <tr>
          <td style="padding:8px 12px;background:#f9fafb;border-radius:8px;">
            <span style="font-size:20px;">🍽️</span>
            <span style="font-size:14px;color:#374151;margin-left:8px;">
              ${isRo ? "Restaurante și cafenele recomandate" : "Recommended restaurants & cafés"}
            </span>
          </td>
        </tr>
        <tr><td style="padding:4px;"></td></tr>
        <tr>
          <td style="padding:8px 12px;background:#f9fafb;border-radius:8px;">
            <span style="font-size:20px;">🎭</span>
            <span style="font-size:14px;color:#374151;margin-left:8px;">
              ${isRo ? "Hartă interactivă și locații favorite" : "Interactive map and saved places"}
            </span>
          </td>
        </tr>
        <tr><td style="padding:4px;"></td></tr>
        <tr>
          <td style="padding:8px 12px;background:#f9fafb;border-radius:8px;">
            <span style="font-size:20px;">💡</span>
            <span style="font-size:14px;color:#374151;margin-left:8px;">
              ${isRo ? "Aeroport, transport public și vaporetto" : "Airport, public transport and vaporetto"}
            </span>
          </td>
        </tr>
      </table>
    </div>

    <!-- Book CTA -->
    <div style="background:#102a43;border-radius:16px;padding:28px;text-align:center;margin-bottom:24px;">
      <p style="color:#ffffff;font-size:16px;margin:0 0 16px;font-weight:600;">
        ${isRo
          ? "🏠 Cauți cazare premium în Timișoara?"
          : "🏠 Looking for premium accommodation in Timișoara?"
        }
      </p>
      <a href="${siteUrl}/cazare" style="display:inline-block;padding:12px 32px;background:#ffffff;color:#1e3a5f;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
        ${isRo ? "Vezi Apartamentele Noastre" : "View Our Apartments"}
      </a>
    </div>

    <!-- Footer -->
    <div style="text-align:center;padding-top:16px;border-top:1px solid #e5e7eb;">
      <p style="font-size:12px;color:#9ca3af;margin:8px 0;">
        © ${new Date().getFullYear()} RealTrust ApArt Hotel · Timișoara, România
      </p>
      <p style="font-size:11px;color:#9ca3af;line-height:1.6;">
        ${isRo
          ? "Ai primit acest email pentru că ai solicitat ghidul turistic gratuit."
          : "You received this email because you requested the free tourist guide."
        }
        <br /><a href="${siteUrl}/politica-confidentialitate${isRo ? "" : "?lang=en"}" style="color:#6b7280;">${isRo ? "Politica de confidențialitate" : "Privacy Policy"}</a>
      </p>
    </div>
  </div>
</body>
</html>`;

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: "RealTrust <info@realtrust.ro>",
        to: [normalizedEmail],
        subject,
        html,
      }),
    });

    if (!emailResponse.ok) {
      const errText = await emailResponse.text();
      console.error("Resend error:", errText);
      return new Response(
        JSON.stringify({ error: "Failed to send email" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Tourist guide email sent");

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Send guide email error:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
