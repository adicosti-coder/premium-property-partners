-- Booking alignment: seven explicitly confirmed values; other aggregates read 2026-11-30.
-- Existing NordOne row retains its price and identity; the legacy Ring-labelled row is merged.
WITH merged AS (
 UPDATE public.property_live_data target SET
 booking_com_url=legacy.booking_com_url,
 booking_url=coalesce(target.booking_url,legacy.booking_url)
 FROM public.property_live_data legacy
 WHERE target.property_slug='nordone-apart-hotel-premium'
 AND legacy.property_slug='ring-apart-hotel-spacious-deluxe'
 RETURNING target.property_slug
)
DELETE FROM public.property_live_data WHERE property_slug='ring-apart-hotel-spacious-deluxe'
AND EXISTS (SELECT 1 FROM merged);

WITH verified(slug,rating,review_count,booking_com_url) AS (VALUES
('nordone-apart-hotel-premium', 9.9, 14, 'https://www.booking.com/hotel/ro/nordone-modern-residence-underground-private-parking-and-big-balcony-by-realtrus.ro.html'),
('green-forest-apart-hotel', 9.3, 32, 'https://www.booking.com/hotel/ro/green-forest-apart-deluxe-2-rooms-with-parking-near-amazonia.ro.html'),
('fructus-plaza-ultracentral-apart-hotel', 9.5, 83, 'https://www.booking.com/hotel/ro/fructus-plaza-ultracentral-deluxe-apartment-plus-free-parking.ro.html'),
('fullview-studio-deluxe', 9.3, 13, 'https://www.booking.com/hotel/ro/cross-square-house-by-realtrust.ro.html'),
('avenue-of-mara-apart-hotel', 9.4, 141, 'https://www.booking.com/hotel/ro/avenue-of-mara-ultracentral-deluxe-studio-plus-free-parking.ro.html'),
('helios-apart-hotel', 9.5, 21, 'https://www.booking.com/hotel/ro/helios-apartment-timisoara.ro.html'),
('ateneo-trevi-2-apart-hotel', 9.5, 8, 'https://www.booking.com/hotel/ro/attractive-house-2-level-home-2br-2-baths-big-terrace-private-3-car-yard-parking.ro.html'),
('sunset-da-ra-studio-deluxe', 9.3, 62, 'https://www.booking.com/hotel/ro/mara-sunset-studio.ro.html'),
('ateneo-apart-hotel-studio-deluxe', 9.4, 35, 'https://www.booking.com/hotel/ro/ateneo-studio-deluxe-modern-apartment-big-balcony-plus-free-parking-timisoara.ro.html'),
('modern-studio-apart-hotel', 9.8, 21, 'https://www.booking.com/hotel/ro/modern-studio-to-aquapark-amazonia-babes-hospital-and-cardiology.ro.html'),
('moonlight-emerald-suite', 9.6, 5, 'https://www.booking.com/hotel/ro/moonlight-emerald-suite-with-balcony-amp-covered-private-parking-by-realtrust.ro.html'),
('xcity-3-apart-hotel', 9.9, 12, 'https://www.booking.com/hotel/ro/xcity-3-apart-deluxe-apartment-plus-parking.ro.html'),
('ring-residence-apart-hotel', 9.4, 8, 'https://www.booking.com/hotel/ro/ring-residence.html'),
('dorobantilor-residence-apart-hotel', 10, 3, 'https://www.booking.com/hotel/ro/dorobantilor-residence-executive-apartment-panoramic-terrace-parking-by-realtrus.ro.html'),
('morning-sun-deluxe-apart-hotel', 10, 3, 'https://www.booking.com/hotel/ro/morning-sun-deluxe-residence-balcony-amp-parking-by-realtrust.ro.html'),
('lirei-deluxe-central-residence-apart-hotel', 10, 2, 'https://www.booking.com/hotel/ro/lyre-deluxe-3-rooms-apartment-by-realtrust.ro.html'),
('ateneo-trevi-2-deluxe-terrace-apart-hotel', 9.2, 47, 'https://www.booking.com/hotel/ro/ateneo-2-rooms-modern-apartment-deluxe-big-terrace.html')
), saved AS (
 UPDATE public.properties p SET booking_rating=v.rating,booking_review_count=v.review_count,booking_com_url=v.booking_com_url
 FROM verified v WHERE p.slug=v.slug AND p.listing_type='cazare'
 RETURNING p.slug,p.booking_url,p.booking_rating,p.booking_review_count,p.booking_com_url
)
INSERT INTO public.property_live_data (property_slug,booking_url,booking_com_url,rating,reviews_count,last_rating_update,scrape_error)
SELECT slug,booking_url,booking_com_url,booking_rating,booking_review_count,now(),NULL FROM saved
ON CONFLICT (property_slug) DO UPDATE SET
 booking_com_url=excluded.booking_com_url,booking_url=coalesce(property_live_data.booking_url,excluded.booking_url),
 rating=excluded.rating,reviews_count=excluded.reviews_count,last_rating_update=excluded.last_rating_update,scrape_error=NULL;
