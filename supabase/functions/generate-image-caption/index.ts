import { requireInternalOrAdmin } from "../_shared/internalOrAdmin.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isUrlAllowed } from "../_shared/urlGuard.ts";
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from "../_shared/rateLimiter.ts";
import { aiChatKey, aiChatModel, aiChatUrl } from "../_shared/freeAi.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`img-caption:${ip}`, { maxRequests: 20, windowMs: 60_000 });
    if (!rl.allowed) return rateLimitExceededResponse(rl.resetAt, corsHeaders);

    const { imageUrl, propertyName, language } = await req.json();
    if (typeof imageUrl !== "string" || !imageUrl || imageUrl.length > 2048) {
      return new Response(JSON.stringify({ error: "imageUrl is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const safeName = typeof propertyName === "string" ? propertyName.slice(0, 120) : "";

    const LOVABLE_API_KEY = aiChatKey();
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    // Try DB cache first
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const sb = createClient(supabaseUrl, serviceKey);
    const lang = language || "ro";
    const normalizedImageUrl = imageUrl.startsWith("http")
      ? imageUrl
      : `${supabaseUrl}/storage/v1/object/public/property-images/${imageUrl}`;

    const guard = isUrlAllowed(normalizedImageUrl);
    if (!guard.ok) {
      return new Response(JSON.stringify({ error: "Image URL not allowed" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    try {
      const { data: cached } = await sb
        .from("image_caption_cache")
        .select("caption")
        .eq("image_url", normalizedImageUrl)
        .eq("language", lang)
        .maybeSingle();

      if (cached?.caption) {
        return new Response(JSON.stringify({ caption: cached.caption, cached: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } catch (e) {
      console.warn("Cache read failed, proceeding to AI:", e);
    }

    // Cache misses trigger paid AI generation: only admins / internal jobs may do that.
    const gate = await requireInternalOrAdmin(req, corsHeaders);
    if (gate) {
      return new Response(JSON.stringify({ caption: null, cached: false }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const langLabel = lang === "en" ? "English" : "Romanian";

    const response = await fetch(aiChatUrl(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: aiChatModel("google/gemini-3.8-flash"),
        messages: [
          {
            role: "system",
            content: `You are a real estate photo descriptor for premium properties. Write a single short caption (max 12 words) in ${langLabel} describing what you see in the image. Focus on the room type, key features, and atmosphere. Be elegant and concise. Examples: "Living spațios cu canapea premium și lumină naturală", "Dormitor matrimonial cu finisaje moderne". Do NOT mention the property name. Return ONLY the caption text, nothing else.`,
          },
          {
            role: "user",
            content: [
               { type: "text", text: `Describe this photo from "${safeName}":` },
               { type: "image_url", image_url: { url: normalizedImageUrl } },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const status = response.status;
      if (status === 429) {
        return new Response(JSON.stringify({ error: "Rate limited" }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (status === 402) {
        return new Response(JSON.stringify({ error: "Credits exhausted" }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error(`AI gateway error: ${status}`);
    }

    const data = await response.json();
    const caption = data.choices?.[0]?.message?.content?.trim() || "";

    // Save to DB cache (fire and forget)
    if (caption) {
      sb.from("image_caption_cache")
        .upsert(
          { image_url: normalizedImageUrl, property_name: safeName, language: lang, caption, updated_at: new Date().toISOString() },
          { onConflict: "image_url,language" }
        )
        .then(({ error }) => { if (error) console.warn("Cache write failed:", error); });
    }

    return new Response(JSON.stringify({ caption }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("Caption error:", e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
