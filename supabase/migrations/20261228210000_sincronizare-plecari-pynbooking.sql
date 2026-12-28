-- Sincronizarea plecărilor din Pynbooking (PMS) în baza site-ului
-- (Adrian, 28 Dec 2026). Plecările de azi/ieri ajung aici cu sursa
-- rezervării, ca cererea automată de recenzie Google să acopere și
-- oaspeții din PMS. Filtrarea pe surse e în cod
-- (_shared/pynbookingDepartures.ts): direct sau Booking cu email personal
-- real din check-in = eligibil (Booking a doua zi după check-out);
-- aliasul @guest.booking.com respins, Airbnb/Expedia/necunoscut blocate,
-- iar emailul neeligibililor nu se stochează (guest_email rămâne null).
-- Lista de suprimare păstrează opozițiile (STOP) și e respectată înainte
-- de orice trimitere.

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
  'Plecări sincronizate zilnic din Pynbooking (PMS) cu sursa rezervării; direct sau Booking cu email personal real sunt eligibili pentru cererea Google.';
COMMENT ON COLUMN public.pms_departures.guest_email IS
  'Doar pentru oaspeții eligibili; null pentru Airbnb/Expedia/necunoscut și pentru aliasul Booking.';
COMMENT ON COLUMN public.pms_departures.google_review_request_sent_at IS
  'Momentul cererii automate de recenzie Google; o singură dată per plecare.';

CREATE INDEX IF NOT EXISTS pms_departures_check_out_idx
  ON public.pms_departures (check_out);

-- Doar service_role (funcțiile server): fără politici anon/authenticated,
-- datele oaspeților nu sunt citibile public.
ALTER TABLE public.pms_departures ENABLE ROW LEVEL SECURITY;

-- Opoziție/dezabonare (STOP): adresele de aici nu primesc cererea Google,
-- verificat înainte de trimitere pe ambele rute (site și PMS).
CREATE TABLE IF NOT EXISTS public.google_review_suppression (
  email text PRIMARY KEY,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.google_review_suppression IS
  'Adrese care s-au opus cererii de recenzie Google (STOP); respectată înainte de orice trimitere.';

ALTER TABLE public.google_review_suppression ENABLE ROW LEVEL SECURITY;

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
