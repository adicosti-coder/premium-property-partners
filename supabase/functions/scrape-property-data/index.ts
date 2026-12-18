import { directScrape, firecrawlFetch } from "../_shared/firecrawlBudget.ts";
import { FIRECRAWL_SCRAPE_URL, firecrawlScrapeBody } from "../_shared/firecrawlV2.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { saveBookingAggregate, canonicalBookingUrl, parseBookingPropertyHtml, resolveShareUrl, scrapeDoHtml, validBookingAggregate } from "../_shared/bookingPage.ts";

interface PropertyLiveData {
  property_slug: string;
  booking_url: string | null;
  booking_com_url: string | null;
}

/**
 * Extract rating (X.Y / 10) and review count from Booking.com markdown.
 * Booking.com pages consistently render patterns like:
 *   "Scored 9.7"  /  "9.7 out of 10"  /  "Rating: 9.7"
 *   "28 reviews"  /  "See 28 guest reviews"  /  "· 28 reviews"
 */
function parseRatingFromMarkdown(md: string): { rating: number | null; reviews: number | null } {
  let rating: number | null = null;
  let reviews: number | null = null;

  // --- RATING ---
  // Pattern priority: more specific first
  const ratingPatterns = [
    /(?:Scored|Rating|Score|Nota|Punctaj)[:\s]*(\d{1,2}(?:\.\d{1,2})?)\s*(?:\/\s*10|out of 10)?/i,
    /(\d{1,2}\.\d{1,2})\s*(?:\/\s*10|out of 10)/i,
    /(?:review score|guest review)[^\d]*(\d{1,2}\.\d{1,2})/i,
    // Booking.com badge format: a standalone decimal like "9.7" near review keywords
    /(?:reviews?|evaluări|recenzii)[^\d]{0,30}(\d\.\d)/i,
    /(\d\.\d)[^\d]{0,30}(?:reviews?|evaluări|recenzii)/i,
  ];

  for (const pat of ratingPatterns) {
    const m = md.match(pat);
    if (m) {
      const val = parseFloat(m[1]);
      if (val > 0 && val <= 10) {
        rating = Math.round(val * 10) / 10; // keep 1 decimal
        break;
      }
    }
  }

  // --- REVIEWS COUNT ---
  const reviewPatterns = [
    /(\d[\d,.']*)\s*(?:reviews?|recenzii|evaluări|guest reviews)/i,
    /(?:reviews?|recenzii|evaluări|See|Vezi)\s*[:\-–]?\s*(\d[\d,.']*)/i,
    /(?:Pe baza a|Based on)\s*(\d[\d,.']*)/i,
  ];

  for (const pat of reviewPatterns) {
    const m = md.match(pat);
    if (m) {
      const cleaned = m[1].replace(/[,.']/g, '');
      const val = parseInt(cleaned, 10);
      if (val > 0 && val < 100000) {
        reviews = val;
        break;
      }
    }
  }

  return { rating, reviews };
}

/** RON to EUR conversion rate */
const RON_TO_EUR = 0.2; // ~5 RON = 1 EUR

/** Last Firecrawl-level failure (HTTP status / payload), surfaced in the run log. */
let lastFirecrawlError: string | null = null;

function noteFirecrawlIssue(status: number, payload: unknown) {
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload ?? {});
  lastFirecrawlError = `Firecrawl ${status}: ${raw.slice(0, 300)}`;
  console.log(lastFirecrawlError);
}

/** Direct public page, then Scrape.do; metered Firecrawl only as last resort. */
async function readPage(url: string, firecrawlKey: string): Promise<{ html: string; markdown: string } | null> {
  const direct = await directScrape(url);
  const directData = direct?.data as { rawHtml?: string; markdown?: string } | undefined;
  if (directData?.markdown) return { html: directData.rawHtml ?? '', markdown: directData.markdown };
  try {
    const html = await scrapeDoHtml(url, Deno.env.get('SCRAPE_DO_API_KEY'));
    if (html && html.length > 2000 && !/captcha|Access Denied/i.test(html.slice(0, 3000))) {
      const markdown = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
      return { html, markdown };
    }
  } catch {
    lastFirecrawlError = 'Pagina nu a putut fi citită prin Scrape.do.';
  }
  if (!firecrawlKey) return null;
  const response = await firecrawlFetch(FIRECRAWL_SCRAPE_URL, {
    method: 'POST', headers: { Authorization: `Bearer ${firecrawlKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(firecrawlScrapeBody(url, ['markdown', 'rawHtml'], { waitFor: 3000 })),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) { noteFirecrawlIssue(response.status, await response.text()); return null; }
  const data = await response.json();
  return { html: data?.data?.rawHtml ?? '', markdown: data?.data?.markdown ?? '' };
}

async function scrapePrice(url: string, firecrawlKey: string): Promise<number | null> {
  try {
    const page = await readPage(url, firecrawlKey);
    if (!page) return null;
    const markdown = page.markdown;
    // Try to match price WITH currency indicator
    // Pattern 1: number followed by currency symbol/name
    const ronMatch = markdown.match(/(\d{2,5})\s*(?:lei|RON|ron)/i);
    const eurMatch = markdown.match(/(\d{2,4})\s*(?:€|EUR|eur)/i)
                  || markdown.match(/(?:€|EUR)\s*(\d{2,4})/i);

    if (eurMatch) {
      const price = Number(eurMatch[1]);
      console.log(`Found EUR price: ${price}`);
      return price > 0 && price < 1000 ? price : null;
    }

    if (ronMatch) {
      const ronPrice = Number(ronMatch[1]);
      const eurPrice = Math.round(ronPrice * RON_TO_EUR);
      console.log(`Found RON price: ${ronPrice}, converted to EUR: ${eurPrice}`);
      return eurPrice > 0 && eurPrice < 1000 ? eurPrice : null;
    }

    // Fallback: generic price pattern — assume RON if value > 100 (likely RON), EUR if <= 100
    const genericMatch = markdown.match(/(?:price|preț|tarif|pret)[^\d]*(\d{2,5})/i);
    if (genericMatch) {
      const val = Number(genericMatch[1]);
      if (val > 100) {
        // Likely RON
        const eurPrice = Math.round(val * RON_TO_EUR);
        console.log(`Generic price ${val} assumed RON, converted to EUR: ${eurPrice}`);
        return eurPrice > 0 && eurPrice < 1000 ? eurPrice : null;
      } else {
        console.log(`Generic price ${val} assumed EUR`);
        return val > 0 ? val : null;
      }
    }

    return null;
  } catch {
    lastFirecrawlError = 'Tariful nu a putut fi citit.';
    return null;
  }
}

/**
 * Scrape rating & review count from a Booking.com URL using markdown + regex.
 * Much more reliable than LLM JSON extraction for simple numeric values.
 */
async function scrapeBookingRating(url: string, firecrawlKey: string): Promise<{ rating: number | null; reviews: number | null }> {
  try {
    const resolvedUrl = url.includes('booking.com') ? await resolveShareUrl(url) : url;
    const page = await readPage(resolvedUrl, firecrawlKey);
    if (!page) return { rating: null, reviews: null };
    const aggregate = parseBookingPropertyHtml(page.html);
    if (validBookingAggregate(aggregate.rating, aggregate.reviewCount)) {
      return { rating: aggregate.rating, reviews: aggregate.reviewCount };
    }
    const parsed = parseRatingFromMarkdown(page.markdown);
    return validBookingAggregate(parsed.rating, parsed.reviews) ? parsed : { rating: null, reviews: null };
  } catch {
    lastFirecrawlError = 'Nota și numărul recenziilor nu au putut fi citite.';
    return { rating: null, reviews: null };
  }
}

import { requireAdmin } from "../_shared/adminAuth.ts";
import { isInternalCall } from "../_shared/cronAuth.ts";

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Scheduled runs authenticate with the internal cron secret; humans with an admin JWT.
  if (!(await isInternalCall(req))) {
    const auth = await requireAdmin(req, corsHeaders);
    if (!auth.ok) return auth.response ?? new Response('Forbidden', { status: 403, headers: corsHeaders });
  }

  try {
    const firecrawlKey = Deno.env.get('FIRECRAWL_API_KEY') ?? '';

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseServiceKey) throw new Error('Configurare indisponibilă.');
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Optional: scrape only specific property
    let targetSlug: string | null = null;
    let triggerSource = 'manual';
    try {
      const body = await req.json();
      if (body?.property_slug !== undefined && (typeof body.property_slug !== 'string' || !/^[a-z0-9-]{1,160}$/.test(body.property_slug))) {
        return new Response(JSON.stringify({ error: 'Identificator proprietate invalid.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      targetSlug = body?.property_slug || null;
      if (body?.trigger_source) triggerSource = String(body.trigger_source).slice(0, 40);
    } catch { /* no body */ }


    const [{ data: liveRows, error: liveError }, { data: catalog, error: catalogError }] = await Promise.all([
      supabase.from('property_live_data').select('property_slug, booking_url, booking_com_url'),
      supabase.from('properties').select('slug, booking_url, booking_com_url').eq('listing_type', 'cazare').eq('is_active', true),
    ]);
    if (liveError || catalogError) throw liveError ?? catalogError;
    const list: PropertyLiveData[] = (catalog ?? []).filter((p) => p.slug && (!targetSlug || p.slug === targetSlug)).map((p) => {
      const row = liveRows?.find((r) => r.property_slug === p.slug);
      return {
        property_slug: p.slug as string,
        booking_url: row?.booking_url ?? p.booking_url,
        booking_com_url: canonicalBookingUrl(row?.booking_com_url) ?? canonicalBookingUrl(p.booking_com_url)
          ?? canonicalBookingUrl(p.booking_url) ?? row?.booking_com_url ?? p.booking_com_url,
      };
    });
    const results: Record<string, any> = {};

    // Start a run log so the Admin tab can show progress and errors.
    const { data: runRow } = await supabase
      .from('booking_scrape_runs')
      .insert({
        status: 'running',
        trigger_source: triggerSource,
        total_properties: list.length,
      })
      .select('id')
      .single();
    const runId: string | null = runRow?.id ?? null;

    let ratingUpdated = 0;
    let priceUpdated = 0;
    let errorCount = 0;
    let lastError: string | null = null;

    for (const prop of list) {
      console.log(`\n--- Processing ${prop.property_slug} ---`);
      lastFirecrawlError = null;

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };


      // Scrape price from Pynbooking
      if (prop.booking_url && prop.booking_url.includes('pynbooking.direct')) {
        const price = await scrapePrice(prop.booking_url, firecrawlKey);
        if (price && price > 0 && price < 1000) {
          updates.price_per_night = price;
          updates.last_price_update = new Date().toISOString();
          updates.scrape_error = null;
        }
      }

      // Scrape rating from Booking.com (if URL exists)
      if (prop.booking_com_url) {
        const { rating, reviews } = await scrapeBookingRating(prop.booking_com_url, firecrawlKey);
        if (rating && rating > 0 && rating <= 10) {
          updates.rating = rating;
          updates.last_rating_update = new Date().toISOString();
        }
        if (reviews && reviews > 0) {
          updates.reviews_count = reviews;
        }
      }

      // Fallback: try to get rating from Pynbooking page if no Booking.com URL
      if (!prop.booking_com_url && prop.booking_url) {
        const { rating, reviews } = await scrapeBookingRating(prop.booking_url, firecrawlKey);
        if (rating && rating > 0 && rating <= 10) {
          updates.rating = rating;
          updates.reviews_count = reviews;
          updates.last_rating_update = new Date().toISOString();
        }
      }

      const { error: updateError } = await supabase
        .from('property_live_data')
        .upsert({ property_slug: prop.property_slug, booking_com_url: prop.booking_com_url, ...updates }, { onConflict: 'property_slug' });

      let syncError = updateError?.message ?? null;
      if (!syncError && prop.booking_com_url && validBookingAggregate(updates.rating, updates.reviews_count)) {
        try {
          const resolved = await resolveShareUrl(prop.booking_com_url);
          await saveBookingAggregate(supabase, prop.property_slug, resolved, updates.rating, updates.reviews_count);
        } catch (error) { syncError = error instanceof Error ? error.message : String(error); }
      }
      results[prop.property_slug] = syncError ? { error: syncError } : updates;

      if (updates.rating) ratingUpdated++;
      if (updates.price_per_night) priceUpdated++;

      const itemError = syncError
        || (!updates.rating && prop.booking_com_url
          ? (lastFirecrawlError || 'Nota nu a putut fi citită de pe Booking')
          : null);
      if (itemError) {
        errorCount++;
        lastError = itemError;
      }

      if (runId) {
        await supabase.from('booking_scrape_items').insert({
          run_id: runId,
          property_slug: prop.property_slug,
          booking_com_url: prop.booking_com_url,
          rating: updates.rating ?? null,
          reviews_count: updates.reviews_count ?? null,
          price_per_night: updates.price_per_night ?? null,
          status: itemError ? 'error' : 'ok',
          error_message: itemError ? itemError.slice(0, 500) : null,
        });
        await supabase
          .from('booking_scrape_runs')
          .update({
            processed_count: Object.keys(results).length,
            rating_updated_count: ratingUpdated,
            price_updated_count: priceUpdated,
            error_count: errorCount,
            last_error: lastError ? lastError.slice(0, 500) : null,
          })
          .eq('id', runId);
      }


      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    if (runId) {
      await supabase
        .from('booking_scrape_runs')
        .update({
          status: errorCount === 0 ? 'success' : (ratingUpdated > 0 ? 'partial' : 'failed'),
          finished_at: new Date().toISOString(),
          processed_count: list.length,
          rating_updated_count: ratingUpdated,
          price_updated_count: priceUpdated,
          error_count: errorCount,
          last_error: lastError ? lastError.slice(0, 500) : null,
        })
        .eq('id', runId);
    }

    return new Response(JSON.stringify({
      success: true,
      run_id: runId,
      rating_updated: ratingUpdated,
      price_updated: priceUpdated,
      errors: errorCount,
      results,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Scrape error:', error);
    const message = error instanceof Error ? error.message : String(error);
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
