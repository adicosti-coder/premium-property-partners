import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireAdmin } from "../_shared/adminAuth.ts";
import {
  scrapeWithScrapeDo,
  extractFromMarkdownWithAI,
  collectImages,
  buildExtracted,
  htmlToTextAndLinks,
} from "./extract.ts";
import { uploadImagesForProperty } from "./storage.ts";
import { cleanListingUrl, directFetchHtml, parseStructuredHtml } from "./directFetch.ts";
import { assertSafePublicUrl } from "../_shared/ssrfGuard.ts";
import { isApprovedListingImportUrl } from "../_shared/listingImportHosts.ts";

/** Each fetched address, redirects included: public and on an approved portal. */
async function assertApprovedListingUrl(raw: string): Promise<URL> {
  if (!isApprovedListingImportUrl(raw)) throw new Error("URL not allowed");
  return assertSafePublicUrl(raw);
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

/** Detect platform from URL */
function detectPlatform(url: string): string {
  if (url.includes('olx.ro')) return 'OLX';
  if (url.includes('imobiliare.ro')) return 'Imobiliare.ro';
  if (url.includes('storia.ro')) return 'Storia';
  if (url.includes('publi24.ro')) return 'Publi24';
  if (url.includes('anuntul.ro')) return 'Anuntul.ro';
  if (url.includes('booking.com')) return 'Booking.com';
  if (url.includes('airbnb.')) return 'Airbnb';
  return 'Altă sursă';
}

/** Build property data for insert */
function buildPropertyData(
  data: Record<string, any>,
  url: string,
  platform: string,
  listingType: string
): Record<string, any> {
  const slug = data.title
    ? data.title.toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
        .substring(0, 80)
    : `import-${Date.now()}`;

  return {
    name: data.title || 'Anunț Importat',
    location: data.location || 'Timișoara',
    description_ro: data.description_short || data.description_full || '',
    description_en: '',
    long_description_ro: data.description_full || '',
    long_description_en: '',
    features: data.features || [],
    booking_url: url,
    tag: listingType === 'vanzare' ? 'De Vânzare' : listingType === 'inchiriere' ? 'De Închiriat' : 'Disponibil',
    listing_type: listingType,
    slug,
    is_active: false,
    capacity: data.rooms ? Number(data.rooms) * 2 : 2,
    bedrooms: data.rooms ? Number(data.rooms) : 1,
    bathrooms: data.bathrooms ? Number(data.bathrooms) : 1,
    size: data.size ? Math.round(Number(data.size)) : 40,
    base_price_per_night: data.price ? Number(data.price) : null,
    capital_necesar: (listingType === 'vanzare' || listingType === 'investitie') ? (data.price ? Number(data.price) : null) : null,
    floor: data.floor || null,
    year_built: data.year_built ? Number(data.year_built) : null,
    parking: data.parking || null,
    heating_type: data.heating_type || null,
    energy_class: data.energy_class || null,
    furnished: data.furnished || null,
    construction_type: data.construction_type || null,
    compartimentare: data.compartimentare || null,
    source_url: url,
    source_platform: platform,
    // contact_name / contact_phone / contact_email are intentionally omitted —
    // those columns do not exist on public.properties (contact info lives on
    // prospect_listings / property owner records, not the published property).
    latitude: data.latitude ? Number(data.latitude) : null,
    longitude: data.longitude ? Number(data.longitude) : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireAdmin(req, corsHeaders);
  if (!auth.ok) return auth.response!;

  try {
    const { url: rawUrl, listing_type, mode, editedData, wait_selector, geo_code, custom_wait } = await req.json();

    if (!rawUrl || typeof rawUrl !== 'string') {
      return new Response(
        JSON.stringify({ success: false, error: 'URL is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const cleanUrl = cleanListingUrl(rawUrl);
    const url = cleanUrl;

    // Only public web addresses: refuse internal networks, loopback, cloud
    // metadata, credentials in the URL and non-standard ports.
    if (mode !== 'save') {
      // The server reads only approved listing portals, never a destination picked per request.
      if (!isApprovedListingImportUrl(cleanUrl)) {
        return new Response(
          JSON.stringify({ success: false, error: 'Importul automat citește doar portalurile de anunțuri aprobate (OLX, Storia, Imobiliare.ro, Publi24, Anuntul.ro, Romimo, Realoria, Booking, Airbnb). Pentru altă sursă, adaugă anunțul manual.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      try {
        await assertSafePublicUrl(cleanUrl);
      } catch {
        return new Response(
          JSON.stringify({ success: false, error: 'Adresa nu este permisă (doar pagini web publice).' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    } else if (!/^https?:\/\//i.test(cleanUrl)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Adresa trebuie să fie http(s).' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const platform = detectPlatform(url);

    // ── MODE: SAVE with pre-edited data ──
    if (mode === 'save' && editedData) {
      const jsonErr = (status: number, step: string, err: unknown) => {
        const message = err instanceof Error ? err.message : String((err as any)?.message ?? err);
        console.error(`[Save] ${step}: ${message}`);
        return new Response(
          JSON.stringify({ success: false, error: `${step}: ${message}`, step }),
          { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      };
      try {
        if (typeof editedData !== 'object' || Array.isArray(editedData)) {
          return jsonErr(400, 'Date invalide', 'editedData trebuie să fie obiect');
        }
        console.log(`[Save] Saving edited listing from ${platform}: ${url}`);
        const allowedTypes = ['vanzare', 'inchiriere', 'cazare', 'investitie'];
        const finalListingType = listing_type || editedData.listing_type || editedData.listing_type_hint || 'vanzare';
        if (!allowedTypes.includes(finalListingType)) {
          return jsonErr(400, 'Tip anunț invalid', finalListingType);
        }
        const rawMin = editedData.minimum_price ?? editedData.min_price_eur;
        const minimumPrice = rawMin === undefined || rawMin === null || rawMin === '' ? null : Number(rawMin);
        if (minimumPrice !== null && (!Number.isFinite(minimumPrice) || minimumPrice <= 0)) {
          return jsonErr(400, 'Preț minim invalid', String(rawMin));
        }

        const propertyData = buildPropertyData(editedData, url, platform, finalListingType);
        // Ensure unique slug (unique index idx_properties_slug)
        const baseSlug = propertyData.slug || `import-${Date.now()}`;
        const { data: clash } = await supabase.from('properties').select('slug').like('slug', `${baseSlug}%`);
        const taken = new Set((clash || []).map((r: any) => r.slug));
        let slug = baseSlug; let n = 2;
        while (taken.has(slug)) slug = `${baseSlug}-${n++}`;
        propertyData.slug = slug;

        const { data: newProperty, error: insertError } = await supabase
          .from('properties').insert(propertyData).select('id, slug, name').single();
        if (insertError) return jsonErr(400, 'Creare proprietate eșuată', insertError);

        if (minimumPrice !== null && (finalListingType === 'vanzare' || finalListingType === 'investitie')) {
          const { error: msErr } = await supabase.from('property_sale_settings').upsert({
            property_id: newProperty.id, min_price_eur: minimumPrice, updated_at: new Date().toISOString(),
          }, { onConflict: 'property_id' });
          if (msErr) console.error('[Save] min price:', msErr.message);
        }

        // Large galleries exceeded CPU limits: cap uploads, keep extra originals as drafts by URL.
        const MAX_IMAGES = 25;
        const publishedUrls = (Array.isArray(editedData.images) ? editedData.images : [])
          .filter((u: unknown) => typeof u === 'string' && /^https?:\/\//.test(u)).slice(0, MAX_IMAGES);
        const allOriginalUrls = (Array.isArray(editedData.allOriginalImages) ? editedData.allOriginalImages : publishedUrls)
          .filter((u: unknown) => typeof u === 'string' && /^https?:\/\//.test(u)).slice(0, MAX_IMAGES);
        for (const u of publishedUrls) if (!allOriginalUrls.includes(u)) allOriginalUrls.push(u);
        console.log(`[Save] Uploading ${allOriginalUrls.length} images (${publishedUrls.length} published)`);
        let result = { published: [] as string[], drafts: 0 };
        try {
          result = await uploadImagesForProperty(allOriginalUrls, publishedUrls, supabase, newProperty.id);
        } catch (imgErr) {
          console.error('[Save] Image upload failed (property saved):', (imgErr as Error)?.message);
        }

        return new Response(
          JSON.stringify({
            success: true, property: newProperty, extracted: editedData,
            images_uploaded: result.published.length, drafts_saved: result.drafts,
            listing_type: finalListingType, minimum_price: minimumPrice,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      } catch (err) {
        return jsonErr(500, 'Eroare neașteptată la salvare', err);
      }
    }

    // ── MODE: PREVIEW ──
    const logs: string[] = [];
    const pushLog = (m: string) => { const l = `[${new Date().toISOString()}] ${m}`; logs.push(l); console.log(l); };
    if (cleanUrl !== url) pushLog(`[Preview] URL curățat de parametri de urmărire: ${cleanUrl}`);

    // Step 1a: free direct fetch (server-rendered sites, agency sites, JSON-LD)
    let markdown = '';
    let pageLinks: string[] = [];
    let structured: Record<string, any> = {};
    let attempts = 0;
    const directHtml = await directFetchHtml(cleanUrl, 12000, { validate: assertApprovedListingUrl });
    if (directHtml) {
      const parsed = htmlToTextAndLinks(directHtml, cleanUrl);
      structured = parseStructuredHtml(directHtml);
      markdown = parsed.text;
      pageLinks = [...parsed.images, ...parsed.links];
      pushLog(`[Direct] Pagină citită direct: ${parsed.text.length} caractere, ${parsed.images.length} imagini, câmpuri structurate: ${Object.keys(structured).join(', ') || '—'}`);
    } else {
      pushLog('[Direct] Pagina nu se poate citi direct — folosesc Scrape.do');
    }

    // Step 1b: Scrape.do for JS-rendered / protected portals
    const directGood = markdown.length > 800 && (structured.title || structured.price);
    if (!directGood) {
      const scrapeDoKey = Deno.env.get('SCRAPE_DO_API_KEY');
      if (scrapeDoKey) {
        const scrapeOpts: Record<string, unknown> = {};
        if (typeof wait_selector === 'string' && wait_selector.trim()) scrapeOpts.waitSelector = wait_selector.trim();
        if (typeof geo_code === 'string' && geo_code.trim()) scrapeOpts.geoCode = geo_code.trim();
        if (typeof custom_wait === 'number' && Number.isFinite(custom_wait)) scrapeOpts.customWait = custom_wait;
        try {
          const r = await scrapeWithScrapeDo(cleanUrl, scrapeDoKey, scrapeOpts);
          logs.push(...r.logs);
          attempts = r.attempts;
          if (r.markdown.length > markdown.length) { markdown = r.markdown; pageLinks = [...pageLinks, ...r.pageLinks]; }
        } catch (e: any) {
          logs.push(...(Array.isArray(e?.logs) ? e.logs : []));
          if (!markdown) throw e;
          pushLog(`[Preview] Scrape.do a eșuat (${e?.message}) — continui cu datele citite direct`);
        }
      } else if (!markdown) {
        throw new Error('Pagina nu a putut fi citită și SCRAPE_DO_API_KEY lipsește');
      }
    }

    // Step 2: AI extraction on text, structured data wins where present
    let finalJsonData: Record<string, any> = {};
    if (markdown.length > 50) {
      pushLog('[Preview] Extracție AI din textul paginii');
      finalJsonData = await extractFromMarkdownWithAI(markdown, cleanUrl);
    } else {
      pushLog('[Preview] Pagina pare blocată sau goală.');
    }
    for (const [k, v] of Object.entries(structured)) {
      if (k === 'images') continue;
      if (v !== null && v !== undefined && v !== '') finalJsonData[k] = v;
    }
    if (Array.isArray(structured.images)) {
      finalJsonData.images = [...structured.images, ...(Array.isArray(finalJsonData.images) ? finalJsonData.images : [])];
    }

    // (Contacts come from the same AI pass above — a second identical call only doubled cost and time.)

    // Step 3: Collect images from all sources
    const imageUrls = collectImages(finalJsonData, pageLinks, markdown, url);
    pushLog(`[Preview] Total images collected: ${imageUrls.length}`);

    // Build result
    const extracted = buildExtracted(finalJsonData, imageUrls, url, platform);

    if (mode === 'preview') {
      return new Response(
        JSON.stringify({ success: true, extracted, logs, attempts }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Legacy save mode (without editedData)
    const finalListingType = listing_type || extracted.listing_type_hint || 'vanzare';
    const propertyData = buildPropertyData(extracted, url, platform, finalListingType);
    {
      // unique index idx_properties_slug — same de-dup as the 'save' branch
      const baseSlug = propertyData.slug || `import-${Date.now()}`;
      const { data: clash } = await supabase.from('properties').select('slug').like('slug', `${baseSlug}%`);
      const taken = new Set((clash ?? []).map((r: { slug: string }) => r.slug));
      let slug = baseSlug; let n = 2;
      while (taken.has(slug)) slug = `${baseSlug}-${n++}`;
      propertyData.slug = slug;
    }

    const { data: newProperty, error: insertError } = await supabase
      .from('properties')
      .insert(propertyData)
      .select('id, slug, name')
      .single();

    if (insertError) {
      return new Response(
        JSON.stringify({ success: false, error: `Failed to create: ${insertError.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const cappedUrls = (imageUrls as unknown[])
      .filter((u: unknown) => typeof u === 'string' && /^https?:\/\//.test(u as string)).slice(0, 25) as string[];
    const result = await uploadImagesForProperty(cappedUrls, cappedUrls, supabase, newProperty.id);

    return new Response(
      JSON.stringify({
        success: true,
        property: newProperty,
        extracted,
        images_uploaded: result.published.length,
        drafts_saved: result.drafts,
        listing_type: finalListingType,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('[Error] Scrape listing error:', error);
    const firecrawlStatus = error?.firecrawl_status ?? null;
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        firecrawl_status: firecrawlStatus,
        logs: [
          ...(Array.isArray(error?.logs) ? error.logs : []),
          `[${new Date().toISOString()}] ${error.name || 'Error'}: ${error.message}`,
          firecrawlStatus ? `Scrape.do HTTP status: ${firecrawlStatus}` : null,
          typeof error?.attempts === 'number' ? `Attempts: ${error.attempts}` : null,
        ].filter(Boolean),
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
