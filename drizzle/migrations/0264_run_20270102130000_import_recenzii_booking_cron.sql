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