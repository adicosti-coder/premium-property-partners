-- Mașină de stări unică per proprietar (Adrian, 24 dec 2026).
-- Un singur rând per număr: starea fluxului în doi pași și zona corectată
-- de proprietar (bate zona din anunț în orice mesaj viitor). Scrierea o fac
-- doar funcțiile server (service role); citirea, doar Admin autentificat.
CREATE TABLE IF NOT EXISTS public.owner_flow_state (
  phone_normalized text PRIMARY KEY,
  state text NOT NULL DEFAULT 'necontactat' CHECK (state IN (
    'necontactat','pas1_trimis','confirmat','pas2_trimis','acord','refuz',
    'intrebare','publicat','inchis','preluare_manuala'
  )),
  owner_corrected_zone text,
  listing_zone text,
  last_event text,
  prospect_listing_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.owner_flow_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_flow_state admin read" ON public.owner_flow_state;
CREATE POLICY "owner_flow_state admin read"
  ON public.owner_flow_state FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));
