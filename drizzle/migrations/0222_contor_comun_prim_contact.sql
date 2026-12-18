-- Contor comun pentru prim contact către proprietari (decizie Adrian, 18 dec 2026).
-- Toate căile de prim contact (automatizare, bulk manual, coada Meta,
-- force/flush/retry, cereri de acord în masă) trec prin worker, care face
-- claim atomic aici înainte de apelul către Meta:
--   * maximum 10 mesaje de prim contact pe zi (ziua din România),
--   * fereastră 09:00–19:00 Europe/Bucharest,
--   * o singură dată per proprietar (vreodată), inclusiv istoricul trimis.
-- Eligibilitatea (proprietar verificat `privat`, scor > 60, prag agenție 85)
-- rămâne în `_shared/ownerOutreachEligibility.ts` și se aplică pe fiecare cale.

CREATE TABLE IF NOT EXISTS public.owner_first_contact_claims (
  phone_normalized text PRIMARY KEY,
  prospect_listing_id uuid REFERENCES public.prospect_listings(id) ON DELETE SET NULL,
  queue_id uuid,
  source text NOT NULL,
  claimed_on date NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'sent', 'historical'))
);

ALTER TABLE public.owner_first_contact_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_first_contact_claims FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.owner_first_contact_claims TO service_role;

CREATE INDEX IF NOT EXISTS idx_owner_first_contact_claims_day
  ON public.owner_first_contact_claims (claimed_on);

-- Backfill: proprietarii care au primit deja un prim contact nu mai primesc altul.
INSERT INTO public.owner_first_contact_claims
  (phone_normalized, prospect_listing_id, queue_id, source, claimed_on, claimed_at, status)
SELECT DISTINCT ON (right(regexp_replace(q.phone_normalized, '\D', '', 'g'), 9))
  '+40' || right(regexp_replace(q.phone_normalized, '\D', '', 'g'), 9),
  q.prospect_listing_id, q.id, q.source,
  (q.sent_at AT TIME ZONE 'Europe/Bucharest')::date, q.sent_at, 'historical'
FROM public.wa_outbound_queue q
WHERE q.source IN ('owner_outreach_auto', 'scraper', 'auto_import', 'auto_score', 'publish_consent_request')
  AND q.status IN ('sent', 'replied')
  AND q.sent_at IS NOT NULL
  AND right(regexp_replace(q.phone_normalized, '\D', '', 'g'), 9) ~ '^7[0-9]{8}$'
ORDER BY right(regexp_replace(q.phone_normalized, '\D', '', 'g'), 9), q.sent_at ASC
ON CONFLICT (phone_normalized) DO NOTHING;

INSERT INTO public.owner_first_contact_claims
  (phone_normalized, prospect_listing_id, queue_id, source, claimed_on, claimed_at, status)
SELECT DISTINCT ON (right(regexp_replace(COALESCE(p.phone_normalized, p.contact_phone), '\D', '', 'g'), 9))
  '+40' || right(regexp_replace(COALESCE(p.phone_normalized, p.contact_phone), '\D', '', 'g'), 9),
  p.id, NULL, 'owner_outreach_auto',
  (COALESCE(p.outreach_status_at, now()) AT TIME ZONE 'Europe/Bucharest')::date,
  COALESCE(p.outreach_status_at, now()), 'historical'
FROM public.prospect_listings p
WHERE p.outreach_status = 'whatsapp_sent'
  AND right(regexp_replace(COALESCE(p.phone_normalized, p.contact_phone, ''), '\D', '', 'g'), 9) ~ '^7[0-9]{8}$'
ORDER BY right(regexp_replace(COALESCE(p.phone_normalized, p.contact_phone), '\D', '', 'g'), 9),
  COALESCE(p.outreach_status_at, now()) ASC
ON CONFLICT (phone_normalized) DO NOTHING;

CREATE OR REPLACE FUNCTION public.claim_owner_first_contact(
  p_phone text,
  p_source text,
  p_prospect_listing_id uuid DEFAULT NULL,
  p_queue_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cap constant integer := 10;
  v_today date := (now() AT TIME ZONE 'Europe/Bucharest')::date;
  v_minutes integer := EXTRACT(HOUR FROM (now() AT TIME ZONE 'Europe/Bucharest'))::integer * 60
                     + EXTRACT(MINUTE FROM (now() AT TIME ZONE 'Europe/Bucharest'))::integer;
  v_tail text := right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 9);
  v_phone text;
  v_existing public.owner_first_contact_claims%ROWTYPE;
  v_sent_today integer;
BEGIN
  IF p_source NOT IN ('owner_outreach_auto', 'scraper', 'auto_import', 'auto_score', 'publish_consent_request') THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'not_first_contact', 'cap', v_cap);
  END IF;
  IF v_tail !~ '^7[0-9]{8}$' THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_phone', 'cap', v_cap);
  END IF;
  v_phone := '+40' || v_tail;

  -- Serializează claim-urile: contorul zilnic nu poate fi depășit în paralel.
  PERFORM pg_advisory_xact_lock(hashtext('owner_first_contact_counter'));

  SELECT * INTO v_existing FROM public.owner_first_contact_claims WHERE phone_normalized = v_phone;
  IF FOUND THEN
    IF p_queue_id IS NOT NULL AND v_existing.queue_id = p_queue_id THEN
      RETURN jsonb_build_object('allowed', true, 'reason', 'already_claimed_this_queue', 'cap', v_cap);
    END IF;
    RETURN jsonb_build_object('allowed', false, 'reason', 'already_contacted', 'cap', v_cap);
  END IF;

  -- Istoric trimis pe orice cale, chiar dacă backfill-ul nu l-a prins.
  IF EXISTS (
    SELECT 1 FROM public.wa_outbound_queue q
    WHERE q.source IN ('owner_outreach_auto', 'scraper', 'auto_import', 'auto_score', 'publish_consent_request')
      AND q.status IN ('sent', 'replied') AND q.sent_at IS NOT NULL
      AND (p_queue_id IS NULL OR q.id <> p_queue_id)
      AND right(regexp_replace(q.phone_normalized, '\D', '', 'g'), 9) = v_tail
  ) OR EXISTS (
    SELECT 1 FROM public.prospect_listings p
    WHERE p.outreach_status IN ('whatsapp_sent', 'outreach_pending')
      AND (p_prospect_listing_id IS NULL OR p.id <> p_prospect_listing_id)
      AND right(regexp_replace(COALESCE(p.phone_normalized, p.contact_phone, ''), '\D', '', 'g'), 9) = v_tail
  ) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'already_contacted', 'cap', v_cap);
  END IF;

  IF v_minutes < 9 * 60 OR v_minutes >= 19 * 60 THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'outside_window', 'cap', v_cap);
  END IF;

  SELECT COUNT(DISTINCT phone_key)::integer INTO v_sent_today FROM (
    SELECT phone_normalized AS phone_key FROM public.owner_first_contact_claims WHERE claimed_on = v_today
    UNION
    SELECT '+40' || right(regexp_replace(q.phone_normalized, '\D', '', 'g'), 9)
    FROM public.wa_outbound_queue q
    WHERE q.source IN ('owner_outreach_auto', 'scraper', 'auto_import', 'auto_score', 'publish_consent_request')
      AND q.status IN ('sent', 'replied')
      AND (q.sent_at AT TIME ZONE 'Europe/Bucharest')::date = v_today
  ) counted;

  IF v_sent_today >= v_cap THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'daily_cap', 'sent_today', v_sent_today, 'cap', v_cap);
  END IF;

  INSERT INTO public.owner_first_contact_claims
    (phone_normalized, prospect_listing_id, queue_id, source, claimed_on, status)
  VALUES (v_phone, p_prospect_listing_id, p_queue_id, p_source, v_today, 'claimed');

  RETURN jsonb_build_object('allowed', true, 'reason', 'claimed', 'sent_today', v_sent_today + 1, 'cap', v_cap);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_owner_first_contact(p_phone text, p_queue_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tail text := right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 9);
  v_deleted integer;
BEGIN
  -- Doar respingerea clară de la Meta eliberează claim-ul; rezultatul
  -- incert (timeout) îl păstrează, ca să nu dublăm mesajul.
  DELETE FROM public.owner_first_contact_claims
  WHERE phone_normalized = '+40' || v_tail AND queue_id = p_queue_id AND status = 'claimed';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_owner_first_contact(text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_owner_first_contact(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_owner_first_contact(text, text, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_owner_first_contact(text, uuid) TO service_role;

-- Pragul unic de agenție 85 (decizie Adrian, 16 dec 2026) și în setările
-- editabile din Admin, unde rămăsese 70; fereastra outbound se închide la 19:00.
UPDATE public.agency_detection_settings SET suspicion_threshold = 85;
ALTER TABLE public.agency_detection_settings ALTER COLUMN suspicion_threshold SET DEFAULT 85;
UPDATE public.wa_agent_settings
SET outbound_send_end_hour = LEAST(COALESCE(outbound_send_end_hour, 19), 19),
    outbound_send_start_hour = GREATEST(COALESCE(outbound_send_start_hour, 9), 9)
WHERE id = 1;

-- Triggerul de auto-enqueue pe scor mare: prag agenție 85 și doar proprietar
-- verificat, ca restul căilor (worker-ul rămâne poarta finală cu contorul).
CREATE OR REPLACE FUNCTION public.enqueue_wa_outbound_on_high_score()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_enabled boolean;
  v_threshold integer;
  v_template text;
  v_phone text;
BEGIN
  SELECT auto_outbound_enabled, outbound_threshold, outbound_template
    INTO v_enabled, v_threshold, v_template
  FROM public.property_vision_settings WHERE id = 1;

  IF COALESCE(v_enabled, false) = false THEN
    RETURN NEW;
  END IF;
  IF COALESCE(NEW.lead_score, 0) < GREATEST(COALESCE(v_threshold, 70), 61) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND COALESCE(OLD.lead_score, -1) = COALESCE(NEW.lead_score, -1)
     AND COALESCE(OLD.quality_analyzed_at, 'epoch'::timestamptz) = COALESCE(NEW.quality_analyzed_at, 'epoch'::timestamptz) THEN
    RETURN NEW;
  END IF;
  IF NEW.seller_type IS DISTINCT FROM 'privat'
     OR COALESCE(NEW.agency_suspicion_score, 0) >= 85
     OR NEW.outreach_status IS NOT NULL
     OR NEW.lifecycle_status IN ('rejected', 'posted', 'expired', 'failed') THEN
    RETURN NEW;
  END IF;

  v_phone := public.normalize_ro_phone(COALESCE(NEW.phone_normalized, NEW.contact_phone));
  IF v_phone IS NULL OR v_phone !~ '^\+407[0-9]{8}$' THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.phone_intelligence
    WHERE phone_number = v_phone
      AND (COALESCE(is_blacklisted, false) OR COALESCE(is_unreachable, false))
  ) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.wa_outbound_queue
    WHERE phone_normalized = v_phone AND status IN ('pending', 'sending', 'sent', 'replied')
  ) OR EXISTS (
    SELECT 1 FROM public.owner_first_contact_claims WHERE phone_normalized = v_phone
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.wa_outbound_queue (
    phone_normalized, prospect_listing_id, template_name, template_language,
    template_params, status, priority, source
  ) VALUES (
    v_phone, NEW.id,
    CASE WHEN NEW.category = 'vanzare' THEN 'outreach_preluare_vanzare_v1' ELSE 'outreach_preluare_inchiriere_v1' END,
    'ro',
    -- Doar zona: worker-ul completează previzualizarea corectă la trimitere.
    jsonb_build_array(
      COALESCE(NEW.zone, 'Timișoara') ||
        CASE WHEN NEW.rooms IS NOT NULL THEN ' (' || NEW.rooms || ' camere)' ELSE '' END
    ),
    'pending',
    CASE WHEN NEW.lead_score >= 85 THEN 10 ELSE 5 END,
    'auto_score'
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;
