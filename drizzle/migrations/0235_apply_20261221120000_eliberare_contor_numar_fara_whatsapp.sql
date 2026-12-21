-- Eliberarea contorului comun la număr fără WhatsApp (decizie Adrian,
-- 21 dec 2026): primele două trimiteri de prim contact au eșuat asincron
-- cu eroarea Meta 131026 „Message undeliverable”, iar claim-urile au rămas
-- consumate (2 din 10). Webhook-ul eliberează de acum claim-ul la 131026;
-- migrația eliberează retroactiv claim-urile deja eșuate definitiv și
-- marchează numerele fără WhatsApp (DNC), ca să nu mai intre în coadă.
-- Pragurile >60/85 și plafonul de 10/zi rămân neschimbate.
--
-- Reversibil și logat: rândurile eliberate intră întregi în
-- owner_first_contact_release_log, pe lotul
-- 'eliberare-contor-131026-2026-12-21'. Revenirea din log:
--   INSERT INTO public.owner_first_contact_claims
--     (phone_normalized, prospect_listing_id, queue_id, source,
--      claimed_on, claimed_at, status)
--   SELECT phone_normalized, prospect_listing_id, queue_id, source,
--          claimed_on, claimed_at, status
--   FROM public.owner_first_contact_release_log
--   WHERE batch = 'eliberare-contor-131026-2026-12-21'
--   ON CONFLICT (phone_normalized) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.owner_first_contact_release_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch text NOT NULL,
  phone_normalized text NOT NULL,
  prospect_listing_id uuid,
  queue_id uuid,
  source text NOT NULL,
  claimed_on date NOT NULL,
  claimed_at timestamptz NOT NULL,
  status text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.owner_first_contact_release_log ENABLE ROW LEVEL SECURITY;
-- Fără politici publice: logul e intern, citibil doar cu service role.

WITH undeliverable AS (
  SELECT c.*
  FROM public.owner_first_contact_claims c
  JOIN public.wa_outbound_queue q ON q.id = c.queue_id
  WHERE c.status = 'claimed'
    AND q.status = 'failed'
    AND q.last_error LIKE 'undeliverable_131026%'
    AND NOT EXISTS (
      SELECT 1 FROM public.owner_first_contact_release_log l
      WHERE l.phone_normalized = c.phone_normalized
        AND l.batch = 'eliberare-contor-131026-2026-12-21'
    )
),
logged AS (
  INSERT INTO public.owner_first_contact_release_log
    (batch, phone_normalized, prospect_listing_id, queue_id, source,
     claimed_on, claimed_at, status, reason)
  SELECT 'eliberare-contor-131026-2026-12-21', phone_normalized,
         prospect_listing_id, queue_id, source, claimed_on, claimed_at,
         status, 'Meta 131026 — Message undeliverable'
  FROM undeliverable
  RETURNING phone_normalized
)
DELETE FROM public.owner_first_contact_claims c
USING logged l
WHERE c.phone_normalized = l.phone_normalized
  AND c.status = 'claimed';

-- Numerele eliberate rămân marcate fără WhatsApp, ca eliberarea să nu
-- poată produce un al doilea prim contact către același număr mort.
INSERT INTO public.wa_dnc_list (phone_normalized, label, reason)
SELECT phone_normalized, 'fără WhatsApp / nelivrabil',
       'Meta 131026 — Message undeliverable'
FROM public.owner_first_contact_release_log
WHERE batch = 'eliberare-contor-131026-2026-12-21'
ON CONFLICT (phone_normalized) DO NOTHING;

UPDATE public.wa_outbound_queue q
SET status = 'cancelled',
    last_error = 'undeliverable_131026: număr fără WhatsApp'
FROM public.owner_first_contact_release_log l
WHERE l.batch = 'eliberare-contor-131026-2026-12-21'
  AND q.status = 'pending'
  AND q.phone_normalized IN (l.phone_normalized, replace(l.phone_normalized, '+', ''));
