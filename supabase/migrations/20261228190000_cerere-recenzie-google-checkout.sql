-- Cerere automată de recenzie Google la check-out (Adrian, 28 Dec 2026).
-- O singură trimitere per rezervare directă confirmată, în ziua check-out-ului
-- sau a doua zi, pe emailul rezervării. Coloana marchează trimiterea și e
-- revendicată atomic de funcția google-review-request înainte de trimitere.

ALTER TABLE public.booking_requests
  ADD COLUMN IF NOT EXISTS google_review_request_sent_at timestamptz;

COMMENT ON COLUMN public.booking_requests.google_review_request_sent_at IS
  'Momentul cererii automate de recenzie Google; o singură dată per rezervare.';

-- De două ori pe zi (07:20 și 15:20 UTC ≈ 09:20/17:20 iarna, 10:20/18:20 vara
-- în Europe/Bucharest): a doua rulare reîncearcă eșecurile din aceeași zi.
SELECT cron.unschedule('google-review-request')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'google-review-request');

SELECT cron.schedule(
  'google-review-request',
  '20 7,15 * * *',
  $$
  SELECT net.http_post(
    url := 'https://mvzssjyzbwccioqvhjpo.supabase.co/functions/v1/google-review-request',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', public.get_cron_reconcile_secret()
    ),
    body := '{}'::jsonb
  );
  $$
);
