import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { bookingTargets, canonicalBookingUrl, parseBookingPropertyHtml, resolveShareUrl, saveBookingAggregate, scrapeDoHtml } from '../../supabase/functions/_shared/bookingPage';

describe('Booking refresh', () => {
  it('resolves share links using GET, not HEAD', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('<link rel="canonical" href="https://www.booking.com/hotel/ro/ring-residence.html?aid=1">'));
    expect(await resolveShareUrl('https://www.booking.com/Share-621tv9', fetcher)).toBe('https://www.booking.com/hotel/ro/ring-residence.html');
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('GET');
  });
  it('removes tracking parameters and rejects non-Booking URLs', () => {
    expect(canonicalBookingUrl('https://www.booking.com/hotel/ro/ring-residence.html?aid=123#reviews')).toBe('https://www.booking.com/hotel/ro/ring-residence.html');
    expect(canonicalBookingUrl('https://booking.com.attacker.test/hotel/ro/ring.html')).toBeNull();
  });
  it('uses properties as URL fallback and never scrapes orphan slugs', () => {
    expect(bookingTargets([{id:'p1',slug:'trevi',booking_com_url:'https://www.booking.com/hotel/ro/trevi.html'}], [{property_slug:'orphan',booking_com_url:'https://www.booking.com/hotel/ro/wrong.html'}], null))
      .toEqual([{property_id:'p1',property_slug:'trevi',booking_com_url:'https://www.booking.com/hotel/ro/trevi.html'}]);
  });
  it('reads the aggregate score rather than individual featured-review scores', () => {
    expect(parseBookingPropertyHtml('{"aggregateRating":{"ratingValue":"9.2","reviewCount":"47"},"FeaturedReview:1":{"guestName":"Guest","averageScore":10}}'))
      .toMatchObject({rating:9.2,reviewCount:47});
  });
  it('uses Scrape.do independently of Firecrawl credits', async () => {
    const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response('Booking HTML'));
    expect(await scrapeDoHtml('https://www.booking.com/hotel/ro/trevi.html','test-key',fetcher)).toBe('Booking HTML');
    expect(String(fetcher.mock.calls[0]?.[0])).toContain('https://api.scrape.do/');
  });
  it('does not mask a Scrape.do failure as empty success', async () => {
    await expect(scrapeDoHtml('https://www.booking.com/hotel/ro/trevi.html','test-key',vi.fn<typeof fetch>().mockResolvedValue(new Response('unavailable',{status:502}))))
      .rejects.toThrow('Scrape.do 502');
  });
  it('saves the same score and review count in both tables', async () => {
    const writes:Array<{table:string;values:Record<string,unknown>}> = [];
    const store={from:(table:string)=>({
      upsert:async(values:Record<string,unknown>)=>{writes.push({table,values});return {error:null};},
      update:(values:Record<string,unknown>)=>({eq:async()=>{writes.push({table,values});return {error:null};}}),
    })};
    await saveBookingAggregate(store,'trevi','https://www.booking.com/hotel/ro/trevi.html',9.2,47);
    expect(writes.find(w=>w.table==='properties')?.values).toMatchObject({booking_rating:9.2,booking_review_count:47});
    expect(writes.find(w=>w.table==='property_live_data')?.values).toMatchObject({rating:9.2,reviews_count:47});
  });
  it('surfaces a properties write failure', async () => {
    const store={from:()=>({upsert:async()=>({error:null}),update:()=>({eq:async()=>({error:{message:'write failed'}})})})};
    await expect(saveBookingAggregate(store,'trevi','https://www.booking.com/hotel/ro/trevi.html',9.2,47)).rejects.toThrow('write failed');
  });
  const sql=readFileSync('supabase/scripts/sync_booking_ratings_20261130.sql','utf8');
  const rows=[...sql.matchAll(/\('([^']+)', ([\d.]+), (\d+), '(https:[^']+)'\)/g)].map(m=>({slug:m[1],rating:Number(m[2]),count:Number(m[3]),url:m[4]}));
  it('covers all 17 distinct accommodations with canonical Booking URLs',()=>{
    expect(rows).toHaveLength(17);
    expect(new Set(rows.map(r=>r.slug)).size).toBe(17);
    for(const row of rows) expect(canonicalBookingUrl(row.url)).toBe(row.url);
  });
  for(const [slug,rating,count] of [
    ['green-forest-apart-hotel',9.3,32],['nordone-apart-hotel-premium',9.9,14],
    ['ring-residence-apart-hotel',9.4,8],['ateneo-trevi-2-deluxe-terrace-apart-hotel',9.2,47],
    ['dorobantilor-residence-apart-hotel',10,3],['morning-sun-deluxe-apart-hotel',10,3],['lirei-deluxe-central-residence-apart-hotel',10,2],
  ] as const) it(`keeps explicitly confirmed values for ${slug}`,()=>{
    expect(rows.find(r=>r.slug===slug)).toMatchObject({rating,count});
  });
});
describe('Booking reviews weekly import auth', () => {
  // Regression: the weekly pg_cron job calls scrape-booking-reviews with no
  // admin user; when the function only accepted requireAdmin, every Monday
  // run got 401 and no December 2026 review was imported (last saved
  // review_date stayed 2026-11-29).
  const fn = readFileSync('supabase/functions/scrape-booking-reviews/index.ts', 'utf8');
  it('accepts the internal cron call like scrape-property-data', () => {
    expect(fn).toContain('isInternalCall');
    expect(fn).toContain('../_shared/cronAuth.ts');
  });
  it('reschedules the weekly job with the internal cron secret, no hardcoded token', () => {
    const sql = readFileSync('supabase/migrations/20270102130000_import-recenzii-booking-cron.sql', 'utf8');
    expect(sql).toContain("cron.schedule(\n  'scrape-booking-reviews-weekly',\n  '0 6 * * 1'");
    expect(sql).toContain("'x-cron-secret', public.get_cron_reconcile_secret()");
    expect(sql).not.toMatch(/Bearer\s+eyJ/);
  });
});
