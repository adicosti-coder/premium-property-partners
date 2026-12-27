// Enriches a scraped prospect listing: AI copywriting (title + structured description)
// + image optimization (resize, single WebP encode, no watermark) + SEO ALT tags.
// Stores results in prospect_listings.{enriched_title, enriched_description, enriched_images, enrichment_status}.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Image, decode } from "https://deno.land/x/imagescript@1.2.17/mod.ts";
import { requireAdmin } from "../_shared/adminAuth.ts";
import { imageToWebp } from "../_shared/webpEncode.ts";
import {
  ENRICHMENT_MAX_IMAGES,
  ENRICHMENT_MAX_IMAGE_BYTES,
  enrichmentImageBudgetExceeded,
  imageDimensionsFromHeader,
  shouldProcessEnrichmentImage,
  truncateDescriptionForAi,
} from "../_shared/enrichmentImagePolicy.ts";
import { fetchStoriaDetail } from "../_shared/storiaDetail.ts";
import { aiChatKey, aiChatUrl, aiEnrichmentRewriteModel } from "../_shared/freeAi.ts";
import {
  AI_QUOTA_ERROR,
  aiQuotaNextRetryAt,
  isAiQuotaError,
} from "../_shared/enrichmentQueuePolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret",
};

const BUCKET = "property-images";
const DEWATERMARK_URL =
  "https://platform.dewatermark.ai/api/object_removal/v2/erase_watermark";

// ---------- Text sanitizer: strip owner/anti-agency phrases ----------
// Order matters: longer multi-word phrases first.
const BANNED_PATTERNS: RegExp[] = [
  /nu\s+(?:vreau|doresc)\s+(?:s[ăa]\s+fie\s+preluat\s+anun[țt]ul|sa\s+fie\s+preluat)[^.\n!?]*/giu,
  /nu\s+(?:vreau|doresc|accept[aă]?m?)\s+(?:colaborare|colabor[ăa]ri|agen[țt]ii?|intermediari)[^.\n!?]*/giu,
  /f[ăa]r[ăa]\s+(?:agen[țt]ii?|intermediari|comision|comisioane)[^.\n!?]*/giu,
  /(?:rog|v[ăa]\s+rog)\s+(?:far[ăa]|fara)\s+(?:agen[țt]ii?|intermediari)[^.\n!?]*/giu,
  /(?:nu\s+sun(?:a[țt]i)?|nu\s+contacta[țt]i)\s+(?:agen[țt]ii?|intermediari)[^.\n!?]*/giu,
  /(?:doar|numai)\s+(?:persoane\s+fizice|cump[ăa]r[ăa]tori\s+direc[țt]i)[^.\n!?]*/giu,
  /(?:strict\s+)?(?:de\s+la\s+)?proprietar(?:i|ul|ului)?(?:\s+direct)?/giu,
  /persoan[ăa]\s+fizic[ăa]/giu,
  /persoane\s+fizice/giu,
  /comision\s*0\s*%?/giu,
  /comision\s+zero/giu,
  /zero\s+comision/giu,
  /f[ăa]r[ăa]\s+comision/giu,
  /no\s+commission/gi,
  /owner\s+only/gi,
  /no\s+agents?/gi,
];

function sanitizeListingText(input: string | null | undefined): string {
  if (!input) return "";
  let s = String(input);
  for (const re of BANNED_PATTERNS) s = s.replace(re, " ");
  // Collapse leftovers: double spaces, orphan punctuation, repeated newlines
  s = s
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/([.,;:!?]){2,}/g, "$1")
    .replace(/(?:^|\n)[\s\-•·]*[.,;:!?]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s;
}

interface ProspectRow {
  id: string;
  title: string | null;
  description: string | null;
  zone: string | null;
  location: string | null;
  rooms: number | null;
  size: number | null;
  price: number | null;
  features: string[] | null;
  images: string[] | null;
  category: string | null;
}

interface EnrichedImage {
  original: string;
  optimized: string;
  alt: string;
}

function roomsLabel(r: number | null | undefined): string {
  if (!r) return "Apartament";
  if (r === 1) return "Garsonieră";
  return `Apartament ${r} camere`;
}

function buildAlt(p: ProspectRow, idx: number): string {
  const room = roomsLabel(p.rooms);
  const zone = p.zone || p.location || "Timișoara";
  const tags = ["Living luminos", "Bucătărie modernă", "Dormitor", "Baie", "Hol", "Balcon"];
  const tag = tags[idx] || `Imagine ${idx + 1}`;
  return `${tag} - ${room} ${zone}, Timișoara - RealTrust`.slice(0, 125);
}

type RewriteResult =
  | { kind: "ok"; title: string; description: string }
  | { kind: "quota" }
  | { kind: "skipped" };

async function rewriteWithAI(p: ProspectRow): Promise<RewriteResult> {
  const apiKey = aiChatKey();
  if (!apiKey) {
    console.warn("LOVABLE_API_KEY missing — skip text rewrite");
    return { kind: "skipped" };
  }

  const cleanTitle = sanitizeListingText(p.title);
  // Descrierile lungi (4.510 caractere la un anunț eșuat) se taie la
  // plafonul din politica unică: promptul nu are nevoie de tot textul.
  const cleanDesc = truncateDescriptionForAi(
    sanitizeListingText(p.description),
  );

  const prompt = `Rescrie acest anunț imobiliar într-un stil premium pentru realtrust.ro (agenție imobiliară).

DATE BRUTE (deja curățate de mențiuni de proprietar):
- Titlu original: ${cleanTitle || "(lipsește)"}
- Descriere originală: ${cleanDesc || "(lipsește)"}
- Zonă: ${p.zone || p.location || "Timișoara"}
- Camere: ${p.rooms ?? "n/a"}, Suprafață: ${p.size ?? "n/a"} mp, Preț: ${p.price ?? "n/a"} EUR
- Dotări detectate: ${(p.features || []).join(", ") || "n/a"}
- Categorie: ${p.category || "vanzare"}

CERINȚE STRICTE:
1. Titlu SEO max 70 caractere, format: "Apartament [Camere] [Stil] – Zona [Cartier], Timișoara"
2. Descriere structurată cu bullet points markdown, secțiuni: **📍 Localizare**, **✨ Finisaje & Dotări**, **💼 Potențial investițional** (mențiune regim hotelier / chirie lungă cu cifre realiste 9,4% ROI pentru Timișoara).
3. Limba română cu diacritice. Curăță greșelile gramaticale. Fără superlative goale.
4. INTERZIS să incluzi (anunțul apare pe site de agenție): "proprietar", "proprietari", "persoană fizică", "persoane fizice", "fără comision", "comision 0%", "comision zero", "fără agenții", "fără intermediari", "nu doresc colaborare", "nu vreau agenții", "doar persoane fizice", "owner", "no agents", "no commission" sau orice variantă similară. Nu menționa cine este vânzătorul; descrie doar proprietatea.
5. Returnează STRICT JSON: {"title":"...","description":"..."} — fără backticks, fără text adițional.`;

  const r = await fetch(aiChatUrl(), {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // Flash-Lite gratuit (contor separat 500/zi): rescrierea nu mai
      // consumă cele 20 cereri/zi împărțite cu Andrei/scorerul.
      model: aiEnrichmentRewriteModel(),
      messages: [
        { role: "system", content: "Ești copywriter imobiliar premium pentru RealTrust Timișoara (AGENȚIE). Nu menționezi niciodată proprietar, persoană fizică, comision sau agenții. Returnezi DOAR JSON valid." },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!r.ok) {
    const t = await r.text().catch(() => "");
    console.error("AI rewrite failed", r.status, t.slice(0, 300));
    // Cotă gratuită epuizată: nu trecem pe ruta plătită și nu pierdem
    // anunțul; coada reîncearcă după resetare (politica unică).
    if (isAiQuotaError(r.status, t)) return { kind: "quota" };
    return { kind: "skipped" };
  }
  const data = await r.json();
  const raw = data.choices?.[0]?.message?.content || "";
  const jsonStr = raw.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  try {
    const parsed = JSON.parse(jsonStr);
    if (parsed.title && parsed.description) {
      // Defense-in-depth: sanitize AI output too, in case it slipped any banned terms.
      const title = sanitizeListingText(String(parsed.title)).slice(0, 150);
      const description = sanitizeListingText(String(parsed.description));
      return { kind: "ok", title, description };
    }
  } catch (e) {
    console.error("AI rewrite JSON parse fail", e, raw.slice(0, 200));
  }
  return { kind: "skipped" };
}

// Try removing source watermarks via Dewatermark.ai. Returns cleaned bytes or null on failure.
async function removeSourceWatermark(bytes: Uint8Array): Promise<Uint8Array | null> {
  const apiKey = Deno.env.get("DEWATERMARK_API_KEY");
  if (!apiKey) return null;
  try {
    const form = new FormData();
    form.append("original_preview_image", new Blob([bytes], { type: "image/jpeg" }), "image.jpg");
    form.append("remove_text", "true");
    form.append("predict_mode", "3.0");
    const resp = await fetch(DEWATERMARK_URL, {
      method: "POST",
      headers: { "X-API-KEY": apiKey },
      body: form,
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) {
      console.warn("dewatermark non-ok", resp.status);
      return null;
    }
    const data = await resp.json();
    const b64: string | undefined = data?.edited_image?.image;
    if (!b64) return null;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (e) {
    console.warn("dewatermark err", (e as Error).message);
    return null;
  }
}

/**
 * O poză, o singură decodare și o singură codare. Forma veche coda
 * JPEG, apoi decoda din nou pentru WebP, cu îmbunătățiri pixel cu
 * pixel între ele — la 6 poze workerul lovea WORKER_RESOURCE_LIMIT
 * (diagnostic 20 dec 2026, politica în enrichmentImagePolicy.ts).
 * Întoarce octeții gata de încărcat sau null (rămâne URL-ul original).
 */
async function processImage(
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string; ext: string } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const ct = r.headers.get("content-type") || "";
    if (!ct.startsWith("image/")) return null;
    // Plafonul de octeți se verifică din antet, înainte de descărcare.
    const declared = Number(r.headers.get("content-length") || 0);
    if (declared > ENRICHMENT_MAX_IMAGE_BYTES) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    // Plafonul de pixeli se verifică din antetul fișierului, înainte de
    // decodare: peste el poza rămâne cu URL-ul original.
    if (!shouldProcessEnrichmentImage(buf.byteLength, imageDimensionsFromHeader(buf))) {
      return null;
    }

    // Step 1: try to remove source watermarks (OLX/Storia/proprietar etc.) via Dewatermark.ai.
    // Fail-open: if API down / no credits, fall back to original bytes.
    const cleaned = await removeSourceWatermark(buf);
    const workingBuf = cleaned ?? buf;
    if (
      !shouldProcessEnrichmentImage(
        workingBuf.byteLength,
        imageDimensionsFromHeader(workingBuf),
      )
    ) {
      return null;
    }

    const decoded = await decode(workingBuf);
    if (!(decoded instanceof Image)) return null;
    const img = decoded as Image;

    // Resize down (preserve aspect) if very large
    if (img.width > 1600) {
      const newH = Math.round((1600 / img.width) * img.height);
      img.resize(1600, newH);
    }

    // NOTE: RealTrust watermark overlay intentionally removed — published listings
    // must not display any watermark (user policy).

    // O singură codare, direct WebP din imaginea deja decodată; JPEG
    // rămâne doar rezervă dacă codarea WebP eșuează.
    try {
      const webp = await imageToWebp(img, 80);
      if (webp.byteLength) {
        return { bytes: webp, contentType: "image/webp", ext: "webp" };
      }
    } catch (e) {
      console.warn("webp encode fail, jpeg fallback", (e as Error).message);
    }
    const jpeg = await img.encodeJPEG(82);
    return { bytes: jpeg, contentType: "image/jpeg", ext: "jpg" };
  } catch (e) {
    console.warn("processImage err", url, (e as Error).message);
    return null;
  }
}

async function enrichImages(
  sb: ReturnType<typeof createClient>,
  prospectId: string,
  p: ProspectRow,
): Promise<EnrichedImage[]> {
  const raw = (p.images || []).filter((u) => typeof u === "string" && /^https?:\/\//i.test(u));
  if (raw.length === 0) return [];
  const slice = raw.slice(0, ENRICHMENT_MAX_IMAGES);
  const out: EnrichedImage[] = [];
  const startedMs = Date.now();

  for (let i = 0; i < slice.length; i++) {
    const url = slice[i];
    // Bugetul de timp pentru poze: după el, restul rămân cu URL-ul
    // original și anunțul se încheie „done”, nu eșuat de platformă.
    const processed = enrichmentImageBudgetExceeded(startedMs, Date.now())
      ? null
      : await processImage(url);
    let optimized = url;
    if (processed) {
      const path = `prospect-enriched/${prospectId}/${i}-${Date.now()}.${processed.ext}`;
      const { error: upErr } = await sb.storage.from(BUCKET).upload(path, processed.bytes, {
        contentType: processed.contentType,
        cacheControl: "31536000",
        upsert: true,
      });
      if (upErr) {
        console.warn("upload fail", path, upErr.message);
      } else {
        const pub = sb.storage.from(BUCKET).getPublicUrl(path);
        optimized = pub.data.publicUrl;
      }
    }
    out.push({ original: url, optimized, alt: buildAlt(p, i) });
  }
  return out;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireAdmin(req, corsHeaders);
  if (!auth.ok) return auth.response!;

  let prospectId: string | null = null;
  try {
    const body = await req.json().catch(() => ({}));
    prospectId = body?.prospect_id || body?.id || null;
    if (!prospectId) {
      return new Response(JSON.stringify({ error: "prospect_id required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: row, error: selErr } = await sb
      .from("prospect_listings")
      .select("id,title,description,zone,location,rooms,size,price,features,images,category,source_url,enrichment_attempts")
      .eq("id", prospectId)
      .maybeSingle();

    if (selErr || !row) {
      return new Response(JSON.stringify({ error: "prospect not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await sb.from("prospect_listings")
      .update({ enrichment_status: "processing", enrichment_error: null })
      .eq("id", prospectId);

    const p = row as unknown as ProspectRow;

    // Storia: datele preluate la scanare sunt adesea incomplete (0 poze,
    // descriere = titlu, fără cartier). Le completăm din pagina anunțului.
    const srcUrl = String((row as any).source_url || "");
    if (srcUrl.includes("storia.ro") &&
        (!(p.images?.length) || (p.description?.length ?? 0) < 300 || !p.zone)) {
      const d = await fetchStoriaDetail(srcUrl);
      if (d) {
        const fix: Record<string, unknown> = {};
        if (d.images.length > (p.images?.length ?? 0)) { p.images = d.images; fix.images = d.images; }
        if (d.description && d.description.length > (p.description?.length ?? 0)) {
          p.description = d.description; fix.description = d.description;
        }
        if (!p.zone && d.district && `${p.title} ${d.description ?? ""}`.toLowerCase().includes(d.district.toLowerCase())) { p.zone = d.district; fix.zone = d.district; }
        if (Object.keys(fix).length) await sb.from("prospect_listings").update(fix).eq("id", prospectId);
      }
    }
    const [rewrite, images] = await Promise.all([
      rewriteWithAI(p),
      enrichImages(sb, prospectId, p),
    ]);

    const quotaExhausted = rewrite.kind === "quota";
    const attempts = Number((row as any).enrichment_attempts ?? 0);
    const update: Record<string, unknown> = {
      enriched_title: rewrite.kind === "ok" ? rewrite.title : p.title,
      enriched_description: rewrite.kind === "ok" ? rewrite.description : p.description,
      enriched_images: images,
      // La cotă epuizată NU e „done”: rămâne în coadă, cu reîncercare
      // după resetare; pozele deja optimizate se păstrează.
      enrichment_status: quotaExhausted ? "failed" : "done",
      enriched_at: quotaExhausted ? null : new Date().toISOString(),
      enrichment_error: rewrite.kind === "ok"
        ? null
        : quotaExhausted
        ? AI_QUOTA_ERROR
        : "ai_rewrite_skipped",
      enrichment_next_retry_at: quotaExhausted
        ? aiQuotaNextRetryAt(Math.max(attempts, 1), Date.now())
        : null,
    };

    const { error: updErr } = await sb.from("prospect_listings").update(update).eq("id", prospectId);
    if (updErr) throw new Error(updErr.message);

    return new Response(JSON.stringify({
      ok: true,
      prospect_id: prospectId,
      images_processed: images.length,
      rewritten: rewrite.kind === "ok",
      quota_exhausted: quotaExhausted,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    console.error("enrich-prospect-listing error:", e);
    if (prospectId) {
      try {
        const sb = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        );
        await sb.from("prospect_listings").update({
          enrichment_status: "failed",
          enrichment_error: (e as Error).message?.slice(0, 500) || "unknown",
        }).eq("id", prospectId);
      } catch (_) { /* ignore */ }
    }
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
