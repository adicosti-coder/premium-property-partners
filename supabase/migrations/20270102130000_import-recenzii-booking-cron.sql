-- Importul săptămânal al recenziilor Booking.com nu a mai adus nimic din
-- 30 noiembrie 2026: jobul pg_cron 'scrape-booking-reviews-weekly' apela
-- funcția doar cu un bearer anon, iar funcția cerea un utilizator admin
-- (requireAdmin), deci fiecare rulare de luni primea 401 și nicio recenzie
-- din decembrie nu a ajuns în property_reviews (ultima review_date salvată:
-- 2026-11-29, ultimul updated_at: 2026-11-30).
--
-- Reparare: funcția acceptă acum și apelul intern cu x-cron-secret
-- (isInternalCall, ca scrape-property-data), iar jobul este reprogramat
-- să trimită secretul intern prin public.get_cron_reconcile_secret(),
-- fără niciun token hardcodat. Programarea rămâne luni 06:00 UTC.
-- După deploy, prima rulare (sau butonul Reîmprospătează din Admin) aduce
-- recenziile lipsă; upsert-ul pe (property_id, booking_review_id) le
-- deduplică pe cele deja salvate.

SELECT cron.unschedule('scrape-booking-reviews-weekly')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'scrape-booking-reviews-weekly');

SELECT cron.schedule(
  'scrape-booking-reviews-weekly',
  '0 6 * * 1',
  $$
  SELECT net.http_post(
    url := 'https://mvzssjyzbwccioqvhjpo.supabase.co/functions/v1/scrape-booking-reviews',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', public.get_cron_reconcile_secret()
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $$
);
