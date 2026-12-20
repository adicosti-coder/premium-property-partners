import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { isInternalCall } from "../_shared/cronAuth.ts";
import { fetchWithRetry } from "../_shared/fetchRetry.ts";
import {
  buildEmberScorerPrompt,
  EMBER_SCORER_MODEL,
  EMBER_SCORER_SYSTEM_PROMPT,
  parseEmberScorerResult,
} from "../_shared/emberScorerPolicy.ts";

/* ──────────────────────────────────────────────────────────────
   AI Lead Scorer for prospect_listings.
   - Triggered by DB after INSERT (or manually via API).
   - Reads description/title/price/location → asks Muse Ember for
     a 0-100 lead_score + breakdown + category suggestion.
   - Writes back lead_score, ai_score_breakdown, category, ai_scored_at.
   - If score > 80 and lifecycle_status='new', the existing AFTER
     UPDATE trigger fires the auto-dial automatically.
─────────────────────────────────────────────────────────────── */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const OWNER_SIGNALS = [
  "proprietar", "direct-de-la-proprietar", "direct proprietar", "de la proprietar",
  "fara comision", "fără comision", "fara intermediar", "privat", "privati",
  "privați", "persoana fizica", "persoană fizică", "persoane fizice",
];

function hasOwnerFilterSignal(prospect: any): boolean {
  if (prospect?.prospect_type === "proprietar") return true;
  const keywords = Array.isArray(prospect?.search_keywords) ? prospect.search_keywords.join(" ") : "";
  const blob = `${prospect?.source_url || ""} ${prospect?.title || ""} ${prospect?.description || ""} ${prospect?.contact_name || ""} ${keywords}`.toLowerCase();
  return OWNER_SIGNALS.some((signal) => blob.includes(signal));
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Allow either: (a) admin JWT, or (b) internal call from DB trigger
  // (x-cron-secret / x-webhook-secret / service_role bearer)
  const authHeader = req.headers.get("Authorization") || "";
  const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
  const SERVICE_KEY_ENV = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const bearerInternal = bearer.length > 0 && SERVICE_KEY_ENV.length > 0 && bearer === SERVICE_KEY_ENV;
  const isInternal = bearerInternal || (await isInternalCall(req));
  if (!isInternal) {
    const auth = await requireAdmin(req, corsHeaders);
    if (!auth.ok) return auth.response!;
  }


  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const MODEL_API_KEY = Deno.env.get("MODEL_API_KEY");
    if (!MODEL_API_KEY) {
      return new Response(JSON.stringify({ error: "MODEL_API_KEY missing", code: "ember_key_missing" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }


    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
    const body = await req.json().catch(() => ({}));
    const prospectId = body.prospect_id || body.id;
    const force = body.force === true;

    if (!prospectId) {
      return new Response(JSON.stringify({ error: "prospect_id required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: prospect, error: fetchErr } = await supabase
      .from("prospect_listings")
      .select("id, title, description, price, currency, location, zone, rooms, size, year_built, floor, features, images, seller_type, agency_suspicion_score, prospect_type, contact_name, contact_phone, phone_normalized, ai_scored_at, source_platform, source_url, search_keywords")
      .eq("id", prospectId)
      .maybeSingle();
    if (fetchErr) throw fetchErr;
    if (!prospect) {
      return new Response(JSON.stringify({ error: "prospect not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (prospect.ai_scored_at && !force) {
      return new Response(JSON.stringify({ skipped: "already scored", id: prospectId }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Prompt compact și anonimizat (fără nume de contact/telefon/URL),
    // ca în testul Ember din 2026-12-15. Verificarea nu mai depinde de
    // cota gratuită Gemini, epuizată din 15 dec 2026 (decizie Adrian).
    const aiRes = await fetchWithRetry(
      "https://api.meta.ai/v1/chat/completions",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${MODEL_API_KEY}` },
        body: JSON.stringify({
          model: EMBER_SCORER_MODEL,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: EMBER_SCORER_SYSTEM_PROMPT },
            { role: "user", content: buildEmberScorerPrompt({ ...prospect, has_contact: !!(prospect.contact_phone || prospect.phone_normalized), images_count: Array.isArray(prospect.images) ? prospect.images.length : null }) },
          ],
        }),
      },
      { label: "prospect-ai-scorer", maxAttempts: 3, baseDelayMs: 2500, maxDelayMs: 30_000, timeoutMs: 120_000, maxBodyChars: 60_000 },
    );

    if (!aiRes.ok) {
      console.error("Ember error:", aiRes.status, aiRes.body.slice(0, 500));
      // Facturare/autentificare refuzată: 402 → prospect-auto-verify pune
      // verificarea pe pauză (circuit breaker) în loc să ardă încercări.
      if (aiRes.status === 401 || aiRes.status === 402 || aiRes.status === 403) {
        await supabase.from("prospect_listings").update({ auto_verify_status: "reîncercare" }).eq("id", prospectId);
        return new Response(JSON.stringify({
          error: "Meta Model API a refuzat cererea (cheie sau facturare) — verificarea se oprește până la remediere.",
          code: "ember_billing_or_key",
          retry: false,
        }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (aiRes.status === 429 || aiRes.status >= 500 || aiRes.status === 0) {
        await supabase
          .from("prospect_listings")
          .update({ auto_verify_status: "reîncercare" })
          .eq("id", prospectId);
        return new Response(JSON.stringify({
          error: "Meta Model API indisponibil temporar — se reîncearcă la următoarea rulare.",
          code: "ember_unavailable",
          retry: true,
        }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      throw new Error(`Ember ${aiRes.status}: ${aiRes.body.slice(0, 300)}`);
    }

    const aiData = JSON.parse(aiRes.body || "{}");
    const rawText = String(aiData?.choices?.[0]?.message?.content ?? "").trim();
    if (!rawText) throw new Error("Empty Ember response");
    const parsed = parseEmberScorerResult(rawText);

    const leadScore = Math.max(0, Math.min(100, parseInt(parsed.lead_score) || 0));
    const ownerSignal = hasOwnerFilterSignal(prospect);
    const isOwnerDirect = ownerSignal || parsed.is_owner_direct === true;
    const finalProspectType = isOwnerDirect ? "proprietar" : (prospect.prospect_type || "necunoscut");

    const ownerSentiment = ["presat", "deschis", "agentie", "neutru"].includes(parsed.owner_sentiment)
      ? parsed.owner_sentiment : "neutru";
    const urgencyLevel = Math.max(0, Math.min(10, parseInt(parsed.urgency_level) || 0));

    const { error: updErr } = await supabase
      .from("prospect_listings")
      .update({
        lead_score: leadScore,
        score: leadScore, // mirror to legacy column
        category: parsed.category,
        prospect_type: finalProspectType,
        owner_sentiment: ownerSentiment,
        urgency_level: urgencyLevel,
        ai_score_breakdown: {
          is_owner_direct: isOwnerDirect,
          owner_filter_signal: ownerSignal,
          hotel_potential: parsed.hotel_potential,
          urgency_signals: parsed.urgency_signals || [],
          owner_sentiment: ownerSentiment,
          urgency_level: urgencyLevel,
          reasoning: parsed.reasoning,
          recommended_pitch: parsed.recommended_pitch,
          model: `meta-direct/${EMBER_SCORER_MODEL}`,
        },
        ai_scored_at: new Date().toISOString(),
      })
      .eq("id", prospectId);
    if (updErr) throw updErr;

    // Auto multimodal photo analysis for promising prospects.
    // Threshold + kill-switch are admin-configurable (property_vision_settings).
    let visionTriggered = false;
    const { data: visionSettings } = await supabase
      .from("property_vision_settings")
      .select("vision_enabled, auto_threshold")
      .eq("id", 1)
      .maybeSingle();
    const visionEnabled = visionSettings?.vision_enabled ?? true;
    const visionThreshold = Number(visionSettings?.auto_threshold ?? 70);
    if (visionEnabled && leadScore >= visionThreshold) {
      visionTriggered = true;
      fetch(`${SUPABASE_URL}/functions/v1/property-vision-score`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${SERVICE_KEY}`,
          "x-webhook-secret": SERVICE_KEY,
        },
        body: JSON.stringify({ prospect_id: prospectId }),
      }).catch((e) => console.error("property-vision-score trigger failed:", e));
    }

    return new Response(JSON.stringify({
      success: true,
      prospect_id: prospectId,
      lead_score: leadScore,
      category: parsed.category,
      will_auto_call: leadScore > 80,
      vision_triggered: visionTriggered,
      vision_threshold: visionThreshold,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e: any) {
    console.error("prospect-ai-scorer error:", e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
