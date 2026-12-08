// deliver-yield-report
// Stores the personalised yield report PDF (generated client-side on /multumire)
// in the private `lead-reports` bucket, returns a 7-day signed URL that can be
// shared over WhatsApp, and optionally emails the PDF to the owner.
//
// Public endpoint: no session required (owners are anonymous at this point), so
// input is strictly validated and IP rate-limited.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { applyRateLimit } from "../_shared/rateLimiter.ts";
import { logLeadEvent } from "../_shared/leadEvents.ts";
import { verifyLeadReportToken } from "../_shared/leadReportToken.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const MAX_PDF_B64 = 4_000_000; // ~3MB binary
const SIGNED_URL_TTL = 60 * 60 * 24 * 7; // 7 days

const b64ToBytes = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const limited = applyRateLimit(req, corsHeaders, { maxRequests: 10, windowMs: 60_000 });
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "Invalid body" }, 400);

    const { pdfBase64, name, leadId, reportToken } = body as Record<string, unknown>;

    if (typeof pdfBase64 !== "string" || pdfBase64.length < 100 || pdfBase64.length > MAX_PDF_B64) {
      return json({ error: "Invalid PDF payload" }, 400);
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(pdfBase64)) return json({ error: "Invalid PDF encoding" }, 400);

    const safeName = typeof name === "string" ? name.trim().slice(0, 80) : "";

    const bytes = b64ToBytes(pdfBase64.replace(/\s/g, ""));
    if (bytes.length < 200) return json({ error: "Invalid PDF payload" }, 400);
    // Must really be a PDF: "%PDF-" header and an "%%EOF" marker near the end.
    const head = String.fromCharCode(...bytes.slice(0, 5));
    const tail = String.fromCharCode(...bytes.slice(-1024));
    if (head !== "%PDF-" || !tail.includes("%%EOF")) return json({ error: "Invalid PDF payload" }, 400);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const tUpload = Date.now();
    const path = `yield-reports/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.pdf`;

    const { error: upErr } = await admin.storage
      .from("lead-reports")
      .upload(path, bytes, { contentType: "application/pdf", upsert: false });

    if (upErr) {
      console.error("deliver-yield-report upload failed:", upErr.message);
      return json({ error: "storage_failed" }, 500);
    }

    const { data: signed, error: signErr } = await admin.storage
      .from("lead-reports")
      .createSignedUrl(path, SIGNED_URL_TTL);

    if (signErr || !signed?.signedUrl) {
      console.error("deliver-yield-report sign failed:", signErr?.message);
      return json({ error: "sign_failed" }, 500);
    }

    const uploadMs = Date.now() - tUpload;

    // Optional: email the PDF straight to the owner.
    let emailSent = false;
    let ownerEmailMs: number | null = null;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    // Bind delivery to the lead only when the caller proves it submitted that
    // lead (HMAC token returned by submit-lead). Email goes only to the
    // address already stored on that lead.
    let boundLead: { id: string; report_pdf_path: string | null; email: string | null } | null = null;
    if (typeof leadId === "string" && typeof reportToken === "string" && await verifyLeadReportToken(leadId, reportToken)) {
      const { data } = await admin.from("leads").select("id, report_pdf_path, email")
        .eq("id", leadId)
        .gte("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString())
        .maybeSingle();
      boundLead = (data as typeof boundLead) ?? null;
    }
    const ownerEmail = boundLead?.email && EMAIL_RE.test(boundLead.email.trim()) ? boundLead.email.trim() : null;
    if (boundLead && ownerEmail && resendKey) {
      const tMail = Date.now();
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "RealTrust <info@realtrust.ro>",
          to: [ownerEmail],
          subject: "Raportul tău de randament — RealTrust Timișoara",
          html: `
            <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px">
              <h2 style="color:#1a365d;margin:0 0 8px">Raportul tău de randament${safeName ? `, ${escapeHtml(safeName)}` : ""}</h2>
              <p style="color:#3c4250;line-height:1.6">Ai atașat rezumatul PDF cu estimarea de randament net (ținta 9,4% pe an),
              defalcarea costurilor și Property Management RealTrust 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb) și planul de colaborare în 3 pași.</p>
              <p style="margin:20px 0"><a href="${signed.signedUrl}" style="background:#8b6914;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Deschide raportul</a></p>
              <p style="color:#6e7480;font-size:12px">Linkul este valabil 7 zile. Ai întrebări? Scrie-ne pe WhatsApp la +40 799 069 256.</p>
            </div>`,
          attachments: [{ filename: "Raport-Randament-RealTrust.pdf", content: pdfBase64.replace(/\s/g, "") }],
        }),
      });
      emailSent = res.ok;
      ownerEmailMs = Date.now() - tMail;
      if (!res.ok) console.error("deliver-yield-report email failed:", res.status);
    }

    // Link the report back to the freshest matching lead so the team dashboard
    // can open the exact PDF the owner received.
    try {
      const leadRow = boundLead;
      if (leadRow?.id) {
        // Never overwrite an already delivered report: a caller who guesses a
        // phone/email must not be able to replace someone else's document.
        if (!(leadRow as any).report_pdf_path) {
          await admin
            .from("leads")
            .update({ report_pdf_path: path, report_delivered_at: new Date().toISOString() })
            .eq("id", leadRow.id)
            .is("report_pdf_path", null);
        }

        await logLeadEvent({
          leadId: leadRow.id,
          type: "pdf_stored",
          status: "success",
          message: "Raport PDF de randament încărcat în storage-ul privat",
          durationMs: uploadMs,
          actor: "deliver-yield-report",
          metadata: { path, size_bytes: bytes.length },
        }, admin);

        if (ownerEmail) {
          await logLeadEvent({
            leadId: leadRow.id,
            type: "owner_email",
            status: emailSent ? "success" : "error",
            message: emailSent
              ? `Raportul a fost trimis pe email către ${ownerEmail}`
              : "Trimiterea raportului pe email a eșuat",
            durationMs: ownerEmailMs,
            actor: "deliver-yield-report",
            metadata: { to: ownerEmail },
          }, admin);
        }
      }
    } catch (linkErr) {
      console.error("deliver-yield-report lead link failed:", (linkErr as Error)?.message);
    }

    return json({ ok: true, url: signed.signedUrl, email_sent: emailSent });
  } catch (err) {
    console.error("deliver-yield-report error:", err);
    return json({ error: "unexpected" }, 500);
  }
});
