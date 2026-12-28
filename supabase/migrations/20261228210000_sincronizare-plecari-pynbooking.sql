-- Sincronizarea plecărilor din Pynbooking (PMS) în baza site-ului
-- (Adrian, 28 Dec 2026). Plecările de azi/ieri ajung aici cu sursa
-- rezervării, ca cererea automată de recenzie Google să acopere și
-- oaspeții direcți din PMS. Filtrarea pe surse e în cod
-- (_shared/pynbookingDepartures.ts): direct + email real = eligibil;
-- Booking (alias @guest.booking.com) și Airbnb = niciodată, iar emailul
-- oaspeților neeligibili nu se stochează (guest_email rămâne null).

CREATE TABLE IF NOT EXISTS public.pms_departures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pynbooking_reservation_id text NOT NULL UNIQUE,
  source text,
  guest_email text,
  check_in date,
  check_out date NOT NULL,
  room_name text,
  status text,
  google_review_eligible boolean NOT NULL DEFAULT false,
  google_review_request_sent_at timestamptz,
  synced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.pms_departures IS
  'Plecări sincronizate zilnic din Pynbooking (PMS) cu sursa rezervării; doar oaspeții direcți cu email real sunt eligibili pentru cererea Google.';
COMMENT ON COLUMN public.pms_departures.guest_email IS
  'Doar pentru oaspeții direcți eligibili; null pentru OTA (aliasul Booking nu se stochează).';
COMMENT ON COLUMN public.pms_departures.google_review_request_sent_at IS
  'Momentul cererii automate de recenzie Google; o singură dată per plecare.';

CREATE INDEX IF NOT EXISTS pms_departures_check_out_idx
  ON public.pms_departures (check_out);

-- Doar service_role (funcțiile server): fără politici anon/authenticated,
-- datele oaspeților nu sunt citibile public.
ALTER TABLE public.pms_departures ENABLE ROW LEVEL SECURITY;

-- De două ori pe zi (07:10 și 15:10 UTC), cu 10 minute înaintea rulărilor
-- cererii de recenzie Google (07:20/15:20 UTC), ca plecările proaspete să
-- fie deja în bază. Fără secretele PYNBOOKING_* funcția răspunde 503 și
-- nu scrie nimic.
SELECT cron.unschedule('pynbooking-departures-sync')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'pynbooking-departures-sync');

SELECT cron.schedule(
  'pynbooking-departures-sync',
  '10 7,15 * * *',
  $$
  SELECT net.http_post(
    url := 'https://mvzssjyzbwccioqvhjpo.supabase.co/functions/v1/pynbooking-departures-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', public.get_cron_reconcile_secret()
    ),
    body := '{}'::jsonb
  );
  $$
);
