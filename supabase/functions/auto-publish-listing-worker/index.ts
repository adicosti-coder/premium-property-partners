import { directScrape, firecrawlFetch } from "../_shared/firecrawlBudget.ts";
import { FIRECRAWL_SCRAPE_URL, firecrawlScrapeBody, parseFirecrawlLinks } from "../_shared/firecrawlV2.ts";
/**
 * auto-publish-listing-worker — single-prospect Fan-out worker.
 *
 * Invoked once per prospect by `auto-publish-listings` to isolate the heavy
 * Sanitizer + Gemini AI Rewrite + insert pipeline. Each invocation gets its
 * OWN edge CPU budget, so the parent dispatcher never hits "CPU Time exceeded"
 * even on large batches.
 *
 * Body: { prospect_id: string, triggered_by?: string, use_ai_rewrite?: boolean }
 *
 * Output: 200 JSON { success, published, property_id?, quality?, reason? }
 */

import { isValidPropertyImageUrl } from "../_shared/propertyImageFilter.ts";
import { filterPropertyImages, synthesizeDescription, applyVisualTags, TAG_LABELS } from "../_shared/imageContentFilter.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { ownerPublishedText, sendAdminText, sendWaText } from "../_shared/listingInspection.ts";
import { checkAutoSend } from "../_shared/waAutoSendGuard.ts";
import { loadImportConfig, sanitizeListingText, type ImportConfigRow } from "../_shared/listingSanitizer.ts";
import { resolveListingBedrooms } from "../_shared/listingRooms.ts";
import { prepareListingCover } from "../_shared/listingCover.ts";
import { aiChatKey, aiChatModel, aiChatUrl } from "../_shared/freeAi.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MIN_QUALITY = 35;

function slugify(s: string): string {
  return (s || "anunt-importat")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .substring(0, 80) || `import-${Date.now()}`;
}

async function isAuthorized(req: Request): Promise<boolean> {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = req.headers.get("x-cron-secret");
  if (cronSecret && serviceKey && cronSecret === serviceKey) return true;
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (token && serviceKey && token === serviceKey) return true;
  return false;
}

async function firecrawlScrape(url: string, key: string, timeoutMs = 22000): Promise<{ markdown: string; images: string[] } | null> {
  const backoffs = [0, 1000, 3000];
  for (let attempt = 0; attempt < backoffs.length; attempt++) {
    if (backoffs[attempt] > 0) await new Promise((r) => setTimeout(r, backoffs[attempt]));
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const direct = attempt === 0 ? await directScrape(url) : null;
      const resp = direct && String((direct as any).data?.markdown ?? "").length > 800 ? new Response(JSON.stringify(direct)) : await firecrawlFetch(FIRECRAWL_SCRAPE_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(firecrawlScrapeBody(url, ["markdown", "html", "links"], { waitFor: 2000, onlyMainContent: false, timeout: 18000 })),
        signal: ctl.signal,
      });
      if (!resp.ok) {
        const isClient = resp.status >= 400 && resp.status < 500 && resp.status !== 429;
        if (isClient) return null;
        continue;
      }
      const data = await resp.json();
      const md = data?.data?.markdown || data?.markdown || "";
      const html = data?.data?.html || data?.html || "";
      const meta = data?.data?.metadata || data?.metadata || {};
      const links: string[] = parseFirecrawlLinks(data);
      const images = links.filter((l) => /\.(jpe?g|png|webp|avif)(\?|$)/i.test(l));
      const re = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/g;
      let m;
      const mdImgs: string[] = [];
      while ((m = re.exec(md)) !== null) { if (!mdImgs.includes(m[1])) mdImgs.push(m[1]); }
      const htmlImgs: string[] = [];
      const pushImg = (raw?: string) => {
        if (!raw || raw.startsWith("data:")) return;
        const first = raw.split(",")[0]?.trim().split(/\s+/)[0];
        if (!first) return;
        try { htmlImgs.push(new URL(first, url).toString()); } catch { /* ignore */ }
      };
      for (const rx of [
        /<img[^>]+(?:src|data-src|data-original|data-lazy-src)=["']([^"']+)["']/gi,
        /<source[^>]+srcset=["']([^"']+)["']/gi,
        /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi,
      ]) { while ((m = rx.exec(html)) !== null) pushImg(m[1]); }
      pushImg(meta?.ogImage || meta?.image);
      return { markdown: md, images: Array.from(new Set([...images, ...mdImgs, ...htmlImgs])).slice(0, 25) };
    } catch (_e) {
      // retry
    } finally {
      clearTimeout(to);
    }
  }
  return null;
}

async function rewriteWithAI(
  title: string,
  sanitized: string,
  listingType: string,
  hints: string[],
  compiledPrompt: string | null,
): Promise<{ title?: string; short?: string; full?: string } | null> {
  const key = aiChatKey();
  if (!key || !sanitized || sanitized.length < 80) return null;
  const hintBlock = hints.length > 0
    ? `\nLECȚII ÎNVĂȚATE DIN CORECȚIILE ADMINULUI:\n- ${hints.slice(0, 12).join("\n- ")}\n`
    : "";
  const systemPrompt = compiledPrompt || `Ești copywriter imobiliar premium pentru RealTrust (agenție din Timișoara).
REGULI STRICTE:
- NU include numere de telefon, emailuri, adrese exacte cu număr stradal.
- NU folosi: "proprietar", "persoană fizică", "fără comision", "comision 0", "direct proprietar".
- Limbaj profesional de agenție, accent pe avantaje și potențial de investiție.`;
  const userPrompt = `Rescrie descrierea pentru un anunț de ${listingType === "inchiriere" ? "închiriere" : "vânzare"}.
Camerele nu sunt dormitoare: 2 camere = 1 dormitor + 1 living, exceptând descrierea originală care precizează explicit 2 dormitoare separate. Nu inventa compartimentarea.
Răspunde STRICT în formatul: ---TITLU---\\n[titlu]\\n---SCURT---\\n[descriere scurtă <200 char]\\n---COMPLET---\\n[descriere completă markdown]
${hintBlock}
TITLU ORIGINAL: ${title}
DESCRIERE: ${sanitized.substring(0, 3000)}`;

  const RETRY_DELAYS = [2000, 5000];
  let resp: Response | null = null;
  for (let attempt = 0; attempt < RETRY_DELAYS.length; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, RETRY_DELAYS[attempt - 1]));
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 25000);
      resp = await fetch(aiChatUrl(), {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: aiChatModel("google/gemini-3.8-flash"),
          messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
        }),
        signal: ctl.signal,
      });
      clearTimeout(to);
      if (resp.ok) break;
      if (resp.status !== 429 && resp.status < 500) break;
    } catch { /* retry */ }
  }
  if (!resp || !resp.ok) return null;
  const data = await resp.json();
  const text: string = data?.choices?.[0]?.message?.content || "";
  const t = text.match(/---TITLU---\s*([\s\S]*?)\s*---SCURT---/)?.[1]?.trim();
  const s = text.match(/---SCURT---\s*([\s\S]*?)\s*---COMPLET---/)?.[1]?.trim();
  const f = text.match(/---COMPLET---\s*([\s\S]*)$/)?.[1]?.trim();
  return { title: t, short: s, full: f };
}

function computeQualityScore(opts: {
  finalDesc: string; finalTitle: string; imageCount: number;
  hasPrice: boolean; hasZone: boolean; hasRooms: boolean; hasSize: boolean;
  removedPhrasesCount: number; removedPhonesCount: number;
}): number {
  let score = 0;
  if (opts.finalDesc.length >= 800) score += 25;
  else if (opts.finalDesc.length >= 400) score += 18;
  else if (opts.finalDesc.length >= 200) score += 10;
  else score += 2;
  if (opts.finalTitle.length >= 30 && opts.finalTitle.length <= 90) score += 10;
  else if (opts.finalTitle.length >= 15) score += 5;
  if (opts.imageCount >= 6) score += 20;
  else if (opts.imageCount >= 3) score += 12;
  else if (opts.imageCount >= 1) score += 5;
  if (opts.hasPrice) score += 12;
  if (opts.hasZone) score += 8;
  if (opts.hasRooms) score += 6;
  if (opts.hasSize) score += 6;
  score -= Math.min(20, opts.removedPhrasesCount * 4);
  score -= Math.min(10, opts.removedPhonesCount * 3);
  return Math.max(0, Math.min(100, Math.round(score)));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const safeJson = (payload: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    if (!(await isAuthorized(req))) return safeJson({ success: false, error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const prospectId: string | undefined = body?.prospect_id;
    const triggeredBy: string = body?.triggered_by || "fan_out";
    const useAiRewrite: boolean = body?.use_ai_rewrite !== false;
    const pendingReviewOnly: boolean = body?.pending_review_only === true;
    const republish: boolean = body?.republish === true;
    const idempotencyKey: string | undefined =
      body?.idempotency_key || req.headers.get("x-idempotency-key") || undefined;
    if (!prospectId) return safeJson({ success: false, error: "missing prospect_id" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const firecrawlKey = Deno.env.get("FIRECRAWL_API_KEY");

    // ── Idempotency gate ────────────────────────────────────────────────────
    // 1) Hard guard: a property already exists for this prospect → done.
    const { data: existingProp } = await supabase
      .from("properties")
      .select("id, slug")
      .eq("migrated_from_prospect_id", prospectId)
      .maybeSingle();
    if (existingProp && !republish) {
      return safeJson({
        success: true, published: false, reason: "idempotent_skip_existing",
        property_id: existingProp.id, idempotency_key: idempotencyKey,
      });
    }
    // 2) Same idempotency_key already attempted in last 10 min → skip duplicate dispatch.
    if (idempotencyKey) {
      const since = new Date(Date.now() - 10 * 60_000).toISOString();
      const { data: dup } = await supabase
        .from("admin_audit_log")
        .select("id")
        .eq("action", "auto_publish_worker_start")
        .eq("entity_id", prospectId)
        .gte("created_at", since)
        .contains("details", { idempotency_key: idempotencyKey })
        .limit(1)
        .maybeSingle();
      if (dup) {
        return safeJson({ success: true, published: false, reason: "idempotent_skip_inflight", idempotency_key: idempotencyKey });
      }
    }
    // Mark start (best-effort)
    try {
      await supabase.from("admin_audit_log").insert({
        action: "auto_publish_worker_start",
        actor_label: "system",
        entity_type: "prospect_listing",
        entity_id: prospectId,
        details: { idempotency_key: idempotencyKey, triggered_by: triggeredBy },
        severity: "info",
      });
    } catch { /* best-effort */ }

    const { data: prospect, error: pErr } = await supabase
      .from("prospect_listings")
      .select("id, source_url, title, description, location, zone, rooms, size, price, currency, floor, year_built, features, images, category, source_platform, enriched_title, enriched_description, enriched_images, enrichment_status, lead_score, prospect_type, phone_normalized")
      .eq("id", prospectId).maybeSingle();
    if (pErr || !prospect) return safeJson({ success: false, error: pErr?.message || "prospect not found" });


    const cat = String(prospect.category || "").toLowerCase().trim();
    const isRent = cat === "inchiriere";
    if (cat !== "vanzare" && !isRent) {
      await supabase.from("prospect_listings").update({
        tags: ["scrape-prospects", "recrutare-management", cat === "hotelier" ? "regim-hotelier" : "inchiriere-proprietar", "andrei-call-queue", "blocked-from-publish"],
        admin_notes: `NU se publică pe site. Lead Andrei: administrare ${cat === "hotelier" ? "regim hotelier" : "totală/parțială"}.`,
        lifecycle_status: "new",
      }).eq("id", prospect.id);
      return safeJson({ success: true, published: false, reason: "recruitment_lead", category: cat });
    }

    // ── Acordul proprietarului (obligatoriu) ────────────────────────────────
    // Un anunț ajunge pe realtrust.ro doar dacă proprietarul a dat acordul pe
    // WhatsApp („CONFIRM”) și nu l-a retras între timp.
    const { data: consentRow } = await supabase
      .from("wa_publish_consents")
      .select("id, status, revoked_at")
      .eq("prospect_listing_id", prospect.id)
      .is("revoked_at", null)
      .in("status", ["granted", "published"])
      .limit(1)
      .maybeSingle();
    // Excepție: publicare manuală decisă explicit de un admin (buton Admin), doar prin admin-manual-publish.
    const adminOverride = body?.admin_override === true;
    if (!consentRow && !adminOverride) {
      return safeJson({
        success: true,
        published: false,
        reason: "owner_consent_required",
        prospect_id: prospect.id,
      });
    }

    if (!firecrawlKey) return safeJson({ success: false, error: "FIRECRAWL_API_KEY not configured" });

    const baseConfig = await loadImportConfig(supabase);
    const { data: learnRows } = await supabase
      .from("listing_import_learnings").select("pattern_type, pattern, metadata").eq("is_active", true).limit(300);
    const forbidden: string[] = [];
    const hints: string[] = [];
    for (const r of (learnRows || []) as any[]) {
      if (r.pattern_type === "phrase") forbidden.push(r.pattern);
      else if (r.pattern_type === "title_hint" || r.pattern_type === "description_hint") hints.push(r.pattern);
      else if (r.pattern_type === "semantic_concept") {
        const variants: string[] = Array.isArray(r.metadata?.variants) ? r.metadata.variants : [];
        for (const v of variants) forbidden.push(v);
        if (r.metadata?.description_hint) hints.push(r.metadata.description_hint);
      }
    }
    const mergedConfig: ImportConfigRow[] = [
      ...baseConfig,
      ...forbidden.map((p) => ({ kind: "forbidden_phrase" as const, pattern: p, replacement: "", is_regex: false, enabled: true })),
    ];
    const { data: promptRow } = await supabase
      .from("listing_import_system_prompts").select("compiled_prompt").eq("is_active", true)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    const compiledPrompt = (promptRow as any)?.compiled_prompt || null;

    const hasEnriched = prospect.enrichment_status === "done" &&
      (prospect.enriched_title || prospect.enriched_description) &&
      Array.isArray(prospect.enriched_images);

    let finalTitle: string;
    let finalShort: string;
    let finalFull: string;
    let finalImages: string[];
    let finalImageAlts: string[] = [];
    let rawMd: string;
    let cleanDesc: ReturnType<typeof sanitizeListingText>;
    let cleanTitle: ReturnType<typeof sanitizeListingText>;

    if (hasEnriched) {
      rawMd = prospect.description || prospect.enriched_description || "";
      cleanDesc = sanitizeListingText(prospect.description || "", mergedConfig);
      cleanTitle = sanitizeListingText(prospect.title || "", mergedConfig);
      if (cleanDesc.refusalDetected || cleanTitle.refusalDetected) {
        await supabase.from("prospect_listings").update({
          admin_notes: `[worker] Refuzat: refusal phrase = "${cleanDesc.refusalMatch || cleanTitle.refusalMatch}"`,
          tags: ["scrape-prospects", "auto-import", "no-agency-refusal"],
        }).eq("id", prospect.id);
        return safeJson({ success: true, published: false, reason: "refusal" });
      }
      finalTitle = (prospect.enriched_title || prospect.title || "Anunț Imobiliar Timișoara").substring(0, 200);
      finalFull = prospect.enriched_description || prospect.description || "";
      finalShort = finalFull.replace(/[*_`#>]/g, "").replace(/\n+/g, " ").trim().substring(0, 220);
      const ei = (prospect.enriched_images as Array<{ optimized?: string; original?: string; alt?: string }>) || [];
      finalImages = ei.map((x) => x.optimized || x.original).filter(Boolean) as string[];
      finalImageAlts = ei.map((x) => x.alt || "").filter(Boolean);
      if (finalImages.length === 0 && Array.isArray(prospect.images)) finalImages = prospect.images;
    } else {
      const scrape = await firecrawlScrape(prospect.source_url, firecrawlKey);
      rawMd = scrape?.markdown || prospect.description || "";
      const rawImages = (scrape?.images && scrape.images.length > 0)
        ? scrape.images : (Array.isArray(prospect.images) ? prospect.images : []);
      if (!rawMd || rawMd.length < 60) return safeJson({ success: true, published: false, reason: "no_content" });
      cleanDesc = sanitizeListingText(rawMd, mergedConfig);
      cleanTitle = sanitizeListingText(prospect.title || "Anunț Imobiliar", mergedConfig);
      if (cleanDesc.refusalDetected || cleanTitle.refusalDetected) {
        await supabase.from("prospect_listings").update({
          admin_notes: `[worker] Refuzat: refusal phrase = "${cleanDesc.refusalMatch || cleanTitle.refusalMatch}"`,
          tags: ["scrape-prospects", "auto-import", "no-agency-refusal"],
        }).eq("id", prospect.id);
        return safeJson({ success: true, published: false, reason: "refusal" });
      }
      finalTitle = cleanTitle.sanitized || "Anunț Imobiliar Timișoara";
      finalShort = cleanDesc.sanitized.substring(0, 220);
      finalFull = cleanDesc.sanitized;
      if (useAiRewrite) {
        const ai = await rewriteWithAI(finalTitle, finalFull, prospect.category || "vanzare", hints, compiledPrompt);
        if (ai?.title) finalTitle = sanitizeListingText(ai.title, mergedConfig).sanitized || finalTitle;
        if (ai?.short) finalShort = sanitizeListingText(ai.short, mergedConfig).sanitized || finalShort;
        if (ai?.full)  finalFull  = sanitizeListingText(ai.full,  mergedConfig).sanitized || finalFull;
      }
      finalImages = rawImages;
    }

    // Acordul proprietarului („DA”) este suficient pentru publicare; doar o respingere explicită a adminului o blochează.
    {
      const { data: insp } = await supabase.from("listing_inspections")
        .select("clean_title, clean_description, status")
        .eq("prospect_listing_id", prospect.id)
        .maybeSingle();
      if (insp?.status === "rejected") return safeJson({ success: true, published: false, reason: "admin_rejected" });
      if (!consentRow && (!insp || !["approved", "approved_waiting_consent", "published"].includes(String(insp.status)))) {
        return safeJson({ success: true, published: false, reason: "admin_inspection_pending" });
      }
      if (insp?.clean_title && insp?.clean_description) {
        finalTitle = String(insp.clean_title).substring(0, 200);
        finalFull = String(insp.clean_description);
        finalShort = finalFull.replace(/^###.*$/gm, "").replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim().substring(0, 220);
    }
    // Nu oferim exclusivitate proprietarilor → titlul nu poate pretinde asta.
    finalTitle = finalTitle.replace(/^\s*(exclusivitate|exclusiv)\s*(realtrust)?\s*[:\-–|]\s*/i, "").trim() || finalTitle;
    }

    finalImages = Array.from(new Set(
      (finalImages || []).filter((u): u is string => typeof u === "string").map((u) => u.trim()).filter(isValidPropertyImageUrl),
    ));
    // Conținut: fără fișiere corupte/negre, logo-uri de magazine, reclame sau hărți.
    const captionByUrl = new Map<string, string>();
    const visualTags = new Set<string>();
    if (finalImages.length) {
      const { kept, checks } = await filterPropertyImages(finalImages);
      for (const c of checks) if (c.ok) {
        if (c.caption) captionByUrl.set(c.url, c.caption);
        for (const t of c.tags ?? []) visualTags.add(t);
      }
      const dropped = checks.filter((c) => !c.ok);
      if (dropped.length) console.log(`[worker] imagini excluse ${prospect.id}: ${dropped.map((d) => d.reason).join(",")}`);
      await supabase.from("admin_audit_log").insert({
        actor_label: "auto-publish-listing-worker", action: "gallery_image_filter",
        entity_type: "prospect_listing", entity_id: prospect.id, severity: "info",
        details: { total: checks.length, kept: kept.length, dropped: dropped.map((d) => ({ url: d.url, reason: d.reason })) },
      }).then(() => {}, () => {});
      finalImages = kept;
    }

    if (finalImages.length === 0) {
      await supabase.from("prospect_listings").update({
        enrichment_status: "pending",
        admin_notes: `[worker] Respins: 0 imagini (re-scrape programat).`,
        tags: ["scrape-prospects", "auto-import", "no-images-rescrape"],
      }).eq("id", prospect.id);
      return safeJson({ success: true, published: false, reason: "no_images" });
    }

    const quality = computeQualityScore({
      finalDesc: finalFull, finalTitle, imageCount: finalImages.length,
      hasPrice: Boolean(prospect.price), hasZone: Boolean(prospect.zone),
      hasRooms: Boolean(prospect.rooms), hasSize: Boolean(prospect.size),
      removedPhrasesCount: cleanDesc.removed.phrases.length + cleanTitle.removed.phrases.length,
      removedPhonesCount: cleanDesc.removed.phones.length + cleanTitle.removed.phones.length,
    });
    if (quality < MIN_QUALITY) {
      await supabase.from("prospect_listings").update({
        admin_notes: `[worker] Respins calitate < ${MIN_QUALITY} (score=${quality})`,
        tags: ["scrape-prospects", "auto-import", "low-quality"],
      }).eq("id", prospect.id);
      return safeJson({ success: true, published: false, reason: "low_quality", quality });
    }

    const listingType = isRent ? "inchiriere" : "vanzare";
    const platform = prospect.source_platform || "unknown";

    // Prepare a cropped cover BEFORE making the page active (no raw-logo flash).
    const cover = await prepareListingCover(finalImages, prospect.id, supabase.storage);
    if (!cover) {
      await supabase.from("prospect_listings").update({
        admin_notes: "[worker] Fotografia principală nu a putut fi prelucrată; publicarea așteaptă o fotografie validă.",
      }).eq("id", prospect.id);
      return safeJson({ success: true, published: false, reason: "cover_processing_failed" });
    }
    const origCover = finalImages[0];
    finalImages[0] = cover;
    const captionsList = finalImages.map((u, i) => captionByUrl.get(i === 0 ? origCover : u) || "");
    const titleAlt = finalTitle.substring(0, 80);
    const aiAlts = captionsList.map((c, i) => c ? `${c} – ${titleAlt}` : ((finalImageAlts as any)?.[i] || titleAlt));
    // Descriere structurată (Descriere generală / Dotări & Finisaje / Compartimentare).
    const enrichedDesc = await synthesizeDescription({
      title: finalTitle,
      originalText: prospect.description || rawMd || finalFull,
      captions: captionsList.filter(Boolean),
      facts: { zona: prospect.zone, camere: prospect.rooms, suprafata_mp: prospect.size, etaj: prospect.floor, an_constructie: prospect.year_built, tip: isRent ? "închiriere" : "vânzare", dotari_vizibile: Array.from(visualTags).map((t) => TAG_LABELS[t]).filter(Boolean) },
    });
    if (enrichedDesc) finalFull = enrichedDesc;

    const propertyData: Record<string, any> = {
      name: finalTitle.substring(0, 200),
      slug: `${slugify(finalTitle)}-${prospect.id.substring(0, 6)}`,
      location: prospect.zone ? `${prospect.zone}, Timișoara` : (prospect.location || "Timișoara"),
      description_ro: finalShort,
      long_description_ro: finalFull,
      description_en: "",
      long_description_en: "",
      features: Array.isArray(prospect.features) ? prospect.features : [],
      listing_type: listingType,
      tag: isRent ? "De Închiriat" : "De Vânzare",
      // Fan-out mode: publish ACTIVE directly (admin can still un-publish from review).
      // Pending-review mode (backfill controlat): salvăm ca DRAFT inactiv (is_active=false)
      // ca anunțul să apară DOAR în Fast Review, nu live pe site.
      is_active: pendingReviewOnly ? false : true,
      needs_review: true,
      quality_score: quality,
      import_source: triggeredBy,
      imported_at: new Date().toISOString(),
      original_source_url: prospect.source_url,
      original_description_raw: rawMd.substring(0, 8000),
      sanitization_log: {
        removed_phones: cleanDesc.removed.phones.length + cleanTitle.removed.phones.length,
        removed_emails: cleanDesc.removed.emails.length + cleanTitle.removed.emails.length,
        removed_addresses: cleanDesc.removed.addresses.length,
        removed_phrases: Array.from(new Set([...cleanDesc.removed.phrases, ...cleanTitle.removed.phrases])),
        ai_rewritten: useAiRewrite,
        used_premium_enrichment: hasEnriched,
        source_platform: platform,
        quality_score: quality,
        fan_out_worker: true,
        pending_review_only: pendingReviewOnly,
      },
      migrated_from_prospect_id: prospect.id,
      rooms: prospect.rooms,
      bedrooms: resolveListingBedrooms(prospect.rooms, prospect.description || rawMd),
      size: prospect.size,
      capacity: prospect.rooms ? prospect.rooms * 2 : 2,
      bathrooms: 1,
      floor: prospect.floor,
      year_built: prospect.year_built,
      base_price_per_night: null,
      capital_necesar: prospect.price,
      images: finalImages,
      image_alts: aiAlts,
      image_path: finalImages[0] || null,
      booking_url: null,
      source_platform: platform,
      source_url: null,
    };
    applyVisualTags(propertyData, visualTags);

    // Re-publicare: actualizăm proprietatea existentă (păstrăm slug-ul/URL-ul
    // și o reactivăm), în loc să inserăm una nouă.
    let inserted: { id: string; slug: string; name: string } | null = null;
    if (republish && existingProp) {
      const { slug: _dropSlug, migrated_from_prospect_id: _dropMig, ...updateData } = propertyData;
      const { data: updated, error: updErr } = await supabase
        .from("properties").update({ ...updateData, is_active: true }).eq("id", existingProp.id)
        .select("id, slug, name").single();
      if (updErr) return safeJson({ success: false, published: false, reason: "update_error", error: updErr.message });
      inserted = updated;
    } else {
      const { data: ins, error: insErr } = await supabase
        .from("properties").insert(propertyData).select("id, slug, name").single();
      if (insErr) {
        const dup = (insErr.message || "").toLowerCase().includes("duplicate");
        return safeJson({ success: !dup, published: false, reason: dup ? "duplicate" : "insert_error", error: insErr.message });
      }
      inserted = ins;
    }

    // Galeria editabilă (property_images) primește aceleași poze, cu coperta prima.
    try {
      await supabase.from("property_images").delete().eq("property_id", inserted.id);
      const rows = finalImages.filter(Boolean).slice(0, 25).map((src: string, i: number) => ({
        property_id: inserted!.id, image_path: src, display_order: i, is_primary: i === 0, is_published: true,
        caption: captionsList[i] || null, alt_text: aiAlts[i] || null,
      }));
      if (rows.length) await supabase.from("property_images").insert(rows);
    } catch (e) {
      console.warn("[auto-publish] gallery sync failed:", (e as Error)?.message);
    }

    await supabase.from("prospect_listings").update({
      // Închirierile rămân și în recrutarea Andrei pentru serviciul de administrare.
      tags: isRent
        ? ["scrape-prospects", "auto-import", "site-published", "recrutare-management", "inchiriere-proprietar", "andrei-call-queue"]
        : ["scrape-prospects", "auto-import", "site-published"],
      admin_notes: `[worker] Publicat ca proprietate ${inserted.id} (q=${quality}).`,
      // Publicat pe site → status „posted” (published) automat, fără aprobare Admin.
      lifecycle_status: "posted",
    }).eq("id", prospect.id);

    await supabase.from("listing_inspections").update({ status: "published", decision_note: inserted.id })
      .eq("prospect_listing_id", prospect.id);

    // Legăm acordul proprietarului de pagina publicată (pentru retragere rapidă).
    if (consentRow) {
      await supabase.from("wa_publish_consents").update({
        status: "published",
        property_id: inserted.id,
        published_at: new Date().toISOString(),
      }).eq("id", consentRow.id);
    }

    // Postarea Facebook/Instagram intră în coadă ("queued"); `social-autopost-drain`
    // o publică la interval fix ca să nu atingem limitele Meta.
    if (consentRow && inserted.slug) {
      try {
        const postText = buildSocialPost({ title: inserted.name, slug: inserted.slug, zone: prospect.zone, rooms: prospect.rooms, size: prospect.size, price: prospect.price, currency: prospect.currency, isRent, tags: visualTags });
        const socialImages = pickSocialImages(finalImages, captionsList);
        const { data: existing } = await supabase.from("social_post_drafts").select("status").eq("property_id", inserted.id).maybeSingle();
        const keepStatus = existing?.status === "posted" || existing?.status === "posting" || (republish && existing);
        await supabase.from("social_post_drafts").upsert({
          property_id: inserted.id, property_slug: inserted.slug, title: inserted.name,
          post_text: postText, images: socialImages,
          status: keepStatus ? existing!.status : (republish ? "draft" : "queued"),
          updated_at: new Date().toISOString(),
        }, { onConflict: "property_id" });
        if (!keepStatus && !republish) {
          await sendAdminText(`🗓️ Postare Facebook/Instagram PROGRAMATĂ\n${inserted.name}\nSe publică automat la următorul interval liber (09–21).\nhttps://realtrust.ro/admin/social-drafts`).catch((e) => console.warn("[auto-publish] social queued WA failed:", e?.message));
        }
      } catch (e) { console.warn("[auto-publish] social queue failed:", (e as Error)?.message); }
    }

    // Proprietarul primește link-ul direct către pagina publicată, dar
    // numai prin poarta unică (Adrian, 24 dec 2026): DNC/refuzul/garda
    // doi pași blochează trimiterea. Ritmul 1/24h se sare — linkul e
    // mesajul cerut de proprietar prin „DA, publicați”, nu un mesaj nou
    // de prezentare. Alertele interne rămân separate, pe sendAdminText.
    if (consentRow && prospect.phone_normalized && inserted.slug && !republish) {
      const ownerText = ownerPublishedText(inserted.slug);
      const guard = await checkAutoSend(supabase, {
        phone: String(prospect.phone_normalized),
        kind: "owner_published_link",
        text: ownerText,
        pairedFollowup: true,
      });
      if (!guard.allowed) {
        console.warn("[auto-publish] owner link blocked by guard:", guard.reason);
      } else {
        const sent = await sendWaText(String(prospect.phone_normalized), ownerText)
          .catch((e) => ({ ok: false, error: String(e) }));
        if (!sent.ok) console.warn("[auto-publish] owner link WA failed:", sent.error);
        else {
          await supabase.from("wa_publish_consents").update({ notes: "owner_link_sent" }).eq("id", consentRow.id);
        }
      }
    }

    // Notificare instant către admin: anunț publicat după acordul proprietarului,
    // ca publicarea să poată fi verificată în primele minute.
    if (consentRow && inserted.slug && !republish) {
      const label = String(prospect.title || "Anunț").slice(0, 120);
      const alert = await sendAdminText( `✅ Publicat automat după „DA": ${label}\nhttps://realtrust.ro/proprietate/${inserted.slug}\nPentru retragere de pe site, răspundeți „2” la acest mesaj.`)
        .catch((e) => { console.warn("[auto-publish] admin notify WA failed:", String(e)); return null; });
      // Răspunsul „2” la această alertă retrage anunțul (handleInspectionDecision).
      if (alert?.ok && alert.id) {
        await supabase.from("listing_inspections").update({ wa_message_id: alert.id })
          .eq("prospect_listing_id", prospect.id).is("decided_at", null);
      }
    }

    // Fire-and-forget: image processing
    if (finalImages.length > 0) {
      const proc = fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/process-listing-images`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
        body: JSON.stringify({ property_id: inserted.id, offset: 1 }),
      }).catch((e) => console.warn("process-listing-images dispatch failed", e?.message));
      // @ts-ignore EdgeRuntime
      if (typeof EdgeRuntime !== "undefined" && (EdgeRuntime as any).waitUntil) EdgeRuntime.waitUntil(proc);
    }

    return safeJson({ success: true, published: true, property_id: inserted.id, slug: inserted.slug, quality });
  } catch (err: any) {
    const message = err?.message || String(err);
    console.error("auto-publish-listing-worker error:", message);
    // Per-prospect failure log — does NOT block other parallel workers.
    try {
      const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const reqBody = await req.clone().json().catch(() => ({} as any));
      const prospectId = reqBody?.prospect_id;
      const idempotencyKey = reqBody?.idempotency_key || req.headers.get("x-idempotency-key");
      const kind = /gemini|ai\.gateway|lovable_api/i.test(message)
        ? "ai_gemini_error"
        : /firecrawl|scrape/i.test(message)
        ? "scrape_error"
        : /html|parse|sanitiz/i.test(message)
        ? "html_corrupt"
        : "worker_error";
      if (prospectId) {
        await sb.from("admin_audit_log").insert({
          action: "auto_publish_worker_failed",
          actor_label: "system",
          entity_type: "prospect_listing",
          entity_id: prospectId,
          details: { error: message, kind, idempotency_key: idempotencyKey },
          severity: "error",
        });
        await sb.from("prospect_listings").update({
          admin_notes: `[worker-fail:${kind}] ${message.substring(0, 280)}`,
        }).eq("id", prospectId);
      }
    } catch (logErr) {
      console.warn("worker fail-logging failed:", (logErr as Error)?.message);
    }
    return safeJson({ success: false, error: message });
  }
});


const RENDER_OBJ = "/storage/v1/object/public/";
function optimizedSocialUrl(u: string): string {
  if (!u.includes(RENDER_OBJ)) return u;
  return `${u.split("?")[0].replace(RENDER_OBJ, "/storage/v1/render/image/public/")}?width=1080&quality=80&resize=contain`;
}

/** Coperta + până la 2 poze cu încăperi diferite (după descrierea AI). */
function pickSocialImages(images: string[], captions: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  images.forEach((u, i) => {
    if (out.length >= 3 || !u) return;
    const room = (captions[i] || "").toLowerCase().split(/\s+/)[0] || `#${i}`;
    if (i > 0 && seen.has(room)) return;
    seen.add(room); out.push(u);
  });
  for (const u of images) { if (out.length >= 3) break; if (u && !out.includes(u)) out.push(u); }
  return out.map(optimizedSocialUrl);
}

function buildSocialPost(p: { title: string; slug: string; zone: string | null; rooms: number | null; size: number | null; price: number | null; currency: string | null; isRent: boolean; tags: Set<string> }): string {
  const where = p.zone ? `${p.zone}, Timișoara` : "Timișoara";
  const facts = [p.rooms ? `${p.rooms} ${p.rooms === 1 ? "cameră" : "camere"}` : null, p.size ? `${p.size} mp` : null].filter(Boolean).join(" · ");
  const sym = String(p.currency || "EUR").toUpperCase() === "RON" ? "lei" : "€";
  const price = p.price ? `${Math.round(Number(p.price)).toLocaleString("ro-RO")} ${sym}${p.isRent ? "/lună" : ""}` : null;
  const extras = Array.from(p.tags).map((t) => TAG_LABELS[t]).filter(Boolean).slice(0, 4);
  return [
    `${p.isRent ? "🔑 De închiriat" : "🏡 De vânzare"} — ${p.title}`,
    `📍 ${where}`,
    facts ? `📐 ${facts}` : null,
    price ? `💶 ${price}` : null,
    extras.length ? `✅ ${extras.join(" · ")}` : null,
    "",
    `Detalii și toate pozele: https://realtrust.ro/proprietate/${p.slug}`,
    "",
    `#Timisoara #imobiliare${p.zone ? ` #${p.zone.replace(/[^\p{L}\p{N}]/gu, "")}` : ""} #RealTrust`,
  ].filter((l) => l !== null).join("\n");
}
