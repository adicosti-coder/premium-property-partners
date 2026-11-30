export interface ScrapedReview {
  guest_name: string;
  guest_country?: string;
  rating: number;
  title?: string;
  content?: string;
  date?: string;
  host_reply?: string;
}

/** Reads a balanced JSON object starting at `start` (must be '{'). */
function readJsonObject(text: string, start: number): string | null {
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

export interface BookingPageData { reviews: ScrapedReview[]; rating: number | null; reviewCount: number | null }

/** Parses the property page HTML: JSON-LD aggregate score and embedded featured reviews. */
export function parseBookingPropertyHtml(html: string): BookingPageData {
  let rating: number | null = null;
  let reviewCount: number | null = null;
  const agg = html.match(/"aggregateRating"\s*:\s*\{[^}]*\}/);
  if (agg) {
    const rv = agg[0].match(/"ratingValue"\s*:\s*"?([\d.]+)/);
    const rc = agg[0].match(/"reviewCount"\s*:\s*"?(\d+)/);
    if (rv && Number(rv[1]) > 0 && Number(rv[1]) <= 10) rating = Number(rv[1]);
    if (rc && Number.isSafeInteger(Number(rc[1]))) reviewCount = Number(rc[1]);
  }
  const reviews: ScrapedReview[] = [];
  const seen = new Set<string>();
  const re = /"FeaturedReview:(\d+)":\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (seen.has(m[1])) continue;
    const raw = readJsonObject(html, m.index + m[0].length - 1);
    if (!raw) continue;
    try {
      const r = JSON.parse(raw);
      const score = Number(r.averageScore);
      if (!r.guestName || !Number.isFinite(score) || score <= 0 || score > 10) continue;
      seen.add(m[1]);
      const content = [r.positiveText, r.negativeText].map((t: unknown) => String(t ?? '').trim()).filter(Boolean).join('\n\n');
      reviews.push({
        guest_name: String(r.guestName),
        guest_country: r.guestCountryCode ? String(r.guestCountryCode).toUpperCase() : undefined,
        rating: score,
        title: r.title ? String(r.title) : undefined,
        content: content || undefined,
        date: r.completed ? new Date(Number(r.completed) * 1000).toISOString().slice(0, 10) : undefined,
      });
    } catch { /* skip malformed */ }
  }
  return { reviews, rating, reviewCount };
}

export function canonicalBookingUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['booking.com', 'www.booking.com'].includes(url.hostname) ||
        !/^\/hotel\/[a-z]{2}\/[^/]+\.html$/.test(url.pathname)) return null;
    return `https://www.booking.com${url.pathname}`;
  } catch { return null; }
}

/** HEAD does not follow Booking Share redirects. Consume the GET body as well. */
export async function resolveShareUrl(value: string, fetcher: typeof fetch = fetch): Promise<string> {
  const canonical = canonicalBookingUrl(value);
  if (canonical) return canonical;
  const url = new URL(value);
  if (!['booking.com', 'www.booking.com'].includes(url.hostname) || !/^\/Share-[\w-]+$/.test(url.pathname)) {
    throw new Error('Link Booking invalid.');
  }
  const response = await fetcher(url.href, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000) });
  const html = await response.text();
  const finalUrl = canonicalBookingUrl(response.url);
  if (finalUrl) return finalUrl;
  const link = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1]
    ?? html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i)?.[1];
  const fromPage = canonicalBookingUrl(link);
  if (fromPage) return fromPage;
  throw new Error('Linkul scurt Booking nu a putut fi rezolvat.');
}

export async function scrapeDoHtml(url: string, key: string | undefined, fetcher: typeof fetch = fetch): Promise<string | null> {
  if (!key) return null;
  const response = await fetcher(`https://api.scrape.do/?token=${encodeURIComponent(key)}&url=${encodeURIComponent(url)}&geoCode=ro`, {
    signal: AbortSignal.timeout(25000),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Scrape.do ${response.status}: ${body.slice(0, 200)}`);
  return body;
}

export interface BookingTarget {
  id: string;
  slug: string | null;
  booking_com_url: string | null;
  booking_url?: string | null;
}
export function bookingTargets(properties: BookingTarget[], live: Array<{ property_slug: string; booking_com_url: string | null }>, targetSlug: string | null) {
  return properties.flatMap((p) => {
    if (!p.slug || (targetSlug && p.slug !== targetSlug)) return [];
    const row = live.find((r) => r.property_slug === p.slug);
    const url = canonicalBookingUrl(row?.booking_com_url) ?? canonicalBookingUrl(p.booking_com_url)
      ?? canonicalBookingUrl(p.booking_url) ?? row?.booking_com_url ?? p.booking_com_url;
    return url ? [{ property_slug: p.slug, booking_com_url: url, property_id: p.id }] : [];
  });
}

/** Do not treat a partial parse as an overall score + total review count. */
export function validBookingAggregate(rating: unknown, count: unknown): rating is number {
  return typeof rating === 'number' && Number.isFinite(rating) && rating > 0 && rating <= 10 &&
    typeof count === 'number' && Number.isSafeInteger(count) && count >= 0;
}

interface WriteResult { error: { message: string } | null }
interface BookingStore {
  from(table: string): {
    update(values: Record<string, unknown>): { eq(column: string, value: string): PromiseLike<WriteResult> };
    upsert(values: Record<string, unknown>, options: { onConflict: string }): PromiseLike<WriteResult>;
  };
}
export async function saveBookingAggregate(store: BookingStore, slug: string, url: string, rating: number, reviewCount: number) {
  if (!validBookingAggregate(rating, reviewCount)) throw new Error('Date Booking invalide.');
  const canonical = canonicalBookingUrl(url);
  if (!canonical) throw new Error('Link Booking invalid.');
  const [live, property] = await Promise.all([
    store.from('property_live_data').upsert({ property_slug: slug, booking_com_url: canonical,
      rating, reviews_count: reviewCount, last_rating_update: new Date().toISOString(), scrape_error: null,
    }, { onConflict: 'property_slug' }),
    store.from('properties').update({ booking_rating: rating, booking_review_count: reviewCount,
      booking_com_url: canonical,
    }).eq('slug', slug),
  ]);
  if (live.error || property.error) throw new Error(live.error?.message ?? property.error?.message ?? 'Salvarea Booking a eșuat.');
}

