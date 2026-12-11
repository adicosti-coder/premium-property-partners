-- 1. Columns for reversible data-quality flags (no lifecycle loss)
ALTER TABLE public.prospect_listings
  ADD COLUMN IF NOT EXISTS data_quality_status text,
  ADD COLUMN IF NOT EXISTS data_quality_flags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS median_eligible boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS data_quality_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS quality_prev_state jsonb;
COMMENT ON COLUMN public.prospect_listings.data_quality_status IS 'ok | incomplete | review | stale | duplicate | junk — set by trigger zzz_prospect_data_quality';
COMMENT ON COLUMN public.prospect_listings.quality_prev_state IS 'Lifecycle/is_active/rejection_reason before an automatic junk/duplicate/stale transition, used to revert';
CREATE INDEX IF NOT EXISTS prospect_listings_median_eligible_idx ON public.prospect_listings (category, zone) WHERE median_eligible;
CREATE INDEX IF NOT EXISTS prospect_listings_dedup_key_idx ON public.prospect_listings (dedup_key) WHERE dedup_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS prospect_listings_dq_status_idx ON public.prospect_listings (data_quality_status);

-- 2. Audit log of every automatic correction
CREATE TABLE IF NOT EXISTS public.prospect_data_cleanup_log (
  id bigserial PRIMARY KEY,
  batch_id text NOT NULL,
  listing_id uuid NOT NULL,
  field text NOT NULL,
  old_value text,
  new_value text,
  rule text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reverted_at timestamptz
);
CREATE INDEX IF NOT EXISTS prospect_data_cleanup_log_listing_idx ON public.prospect_data_cleanup_log (listing_id);
CREATE INDEX IF NOT EXISTS prospect_data_cleanup_log_batch_idx ON public.prospect_data_cleanup_log (batch_id);
GRANT SELECT ON public.prospect_data_cleanup_log TO authenticated;
GRANT ALL ON public.prospect_data_cleanup_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.prospect_data_cleanup_log_id_seq TO service_role;
ALTER TABLE public.prospect_data_cleanup_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read cleanup log" ON public.prospect_data_cleanup_log FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- 3. Metric snapshots (before/after)
CREATE TABLE IF NOT EXISTS public.prospect_data_quality_snapshots (
  id bigserial PRIMARY KEY,
  batch_id text NOT NULL,
  phase text NOT NULL,
  metrics jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.prospect_data_quality_snapshots TO authenticated;
GRANT ALL ON public.prospect_data_quality_snapshots TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.prospect_data_quality_snapshots_id_seq TO service_role;
ALTER TABLE public.prospect_data_quality_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read dq snapshots" ON public.prospect_data_quality_snapshots FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- 4. Explicit, reversible ingestion switch per source
CREATE TABLE IF NOT EXISTS public.prospect_ingest_sources (
  source_platform text PRIMARY KEY,
  ingest_enabled boolean NOT NULL DEFAULT true,
  reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.prospect_ingest_sources TO authenticated;
GRANT ALL ON public.prospect_ingest_sources TO service_role;
ALTER TABLE public.prospect_ingest_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read ingest sources" ON public.prospect_ingest_sources FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins update ingest sources" ON public.prospect_ingest_sources FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
INSERT INTO public.prospect_ingest_sources (source_platform, ingest_enabled, reason) VALUES
  ('BursaImobiliara.ro', false, 'Audit 11 dec 2026: extractor 0% complet — reactivați după reparare'),
  ('Facebook Marketplace', false, 'Audit 11 dec 2026: completitudine 4–14% — reactivați după reparare'),
  ('Grupuri Facebook', false, 'Audit 11 dec 2026: completitudine 4–14% — reactivați după reparare'),
  ('Facebook', false, 'Audit 11 dec 2026: completitudine 4–14% — reactivați după reparare'),
  ('Homezz.ro', true, 'Sursă bună (audit 11 dec 2026)'),
  ('Anuntul.ro', true, 'Sursă bună (audit 11 dec 2026)'),
  ('Storia.ro', true, 'Sursă bună (audit 11 dec 2026)')
ON CONFLICT (source_platform) DO NOTHING;

-- 5. Helpers
CREATE OR REPLACE FUNCTION public._pq_log(b text, lid uuid, f text, o text, n text, r text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.prospect_data_cleanup_log (batch_id, listing_id, field, old_value, new_value, rule)
  SELECT b, lid, f, o, n, r WHERE o IS DISTINCT FROM n
$$;
REVOKE EXECUTE ON FUNCTION public._pq_log(text, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prospect_canonical_zone(p text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE n text; z text;
BEGIN
  IF p IS NULL OR btrim(p) = '' THEN RETURN NULL; END IF;
  n := btrim(regexp_replace(public.tm_norm(regexp_replace(p, '[-_]+', ' ', 'g')), '\s+', ' ', 'g'));
  n := regexp_replace(n, '^(zona|cartierul|cartier)\s+', '');
  z := CASE n
    WHEN 'sagului' THEN 'Calea Șagului' WHEN 'calea sagului' THEN 'Calea Șagului'
    WHEN 'complexul studentesc' THEN 'Complex Studențesc' WHEN 'complex studentesc' THEN 'Complex Studențesc'
    WHEN 'circumvalatiunii' THEN 'Circumvalațiunii'
    WHEN 'aradului' THEN 'Aradului' WHEN 'calea aradului' THEN 'Aradului'
    WHEN 'mosnita' THEN 'Moșnița'
    WHEN 'kuncz' THEN 'Kuntz' WHEN 'kuntz' THEN 'Kuntz'
    WHEN 'centru' THEN 'Centru'   -- Centru and Cetate stay distinct
    WHEN 'cetate' THEN 'Cetate'
    ELSE NULL END;
  IF z IS NOT NULL THEN RETURN z; END IF;
  SELECT tz.name INTO z FROM public.timisoara_zones tz
   WHERE tz.is_active
     AND (public.tm_norm(tz.name) = n OR n = ANY (SELECT public.tm_norm(a) FROM unnest(tz.aliases) a))
     AND n NOT IN ('centru', 'piata unirii', 'piata victoriei')
   ORDER BY (public.tm_norm(tz.name) = n) DESC LIMIT 1;
  IF z IS NOT NULL THEN
    RETURN CASE z WHEN 'Mosnița' THEN 'Moșnița' WHEN 'Complexul Studențesc' THEN 'Complex Studențesc' ELSE z END;
  END IF;
  RETURN btrim(p);
END $$;

CREATE OR REPLACE FUNCTION public.prospect_clean_location(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN p IS NULL THEN NULL
    WHEN p !~ '(\]\(|\]|\(https?:|https?://|\*\*|!\[|^\s*#|data:image)' THEN p
    ELSE nullif(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
      p,
      '!?\[([^\]]*)\]\([^)]*\)?', '\1', 'g'),
      '\]?\(?(https?://|data:image)\S*', '', 'gi'),
      '\s+-\s+Poz[aă]\s*\d+', '', 'gi'),
      '[*\[\]#`>]+', '', 'g'),
      '\s{2,}', ' ', 'g'),
      '[\s,;|•-]+$', '', 'g'), ' ,;-'), '')
  END
$$;

-- 6. Central quality rule (runs last among BEFORE triggers)
CREATE OR REPLACE FUNCTION public.prospect_data_quality()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b text := coalesce(nullif(current_setting('app.quality_batch', true), ''), 'ingest');
  flags text[] := '{}';
  junk text[] := '{}';
  st text;
  t text := coalesce(NEW.title, '');
  tn text := btrim(public.tm_norm(coalesce(NEW.title, '')));
  u text := lower(coalesce(NEW.source_url, ''));
  is_detail boolean;
  is_search boolean;
  cat text := coalesce(NEW.category::text, 'vanzare');
  pmin numeric; pmax numeric; smin numeric := 10; smax numeric := 1000; qmin numeric; qmax numeric;
  seen timestamptz := coalesce(NEW.last_seen_at, NEW.scraped_at, NEW.created_at, now());
  human boolean := NEW.lifecycle_status::text IN ('interested','callback','posted','calling','pending_credentials');
  v text; nppsqm numeric; prev jsonb := NEW.quality_prev_state;
BEGIN
  IF current_setting('app.quality_bypass', true) = 'on' THEN RETURN NEW; END IF;

  -- Source switch (new rows only)
  IF TG_OP = 'INSERT' AND EXISTS (SELECT 1 FROM public.prospect_ingest_sources s
      WHERE s.source_platform = NEW.source_platform AND NOT s.ingest_enabled) THEN
    junk := array_append(junk, 'source_disabled');
  END IF;

  -- URL shape
  is_detail := u ~ '(/d/oferta/|storia\.ro/ro/oferta/|imobiliare\.ro/oferta|/anunt/[^?#]+\.html|bursaimobiliara\.ro/.+-\d+\.html|homezz\.ro/[a-z0-9-]+-\d{5,}\.html|anuntul\.ro/anunt-|facebook\.com/marketplace/item/\d+|facebook\.com/groups/[^/]+/(posts|permalink)/|imobiliare\.ro/[^?#]*-\d{6,})';
  is_search := u ~ '(bing\.com/ck/|google\.[a-z.]+/(search|url)|duckduckgo\.com|storia\.ro/ro/rezultate/|/q-[^/?#]+/?($|\?))'
    OR (u ~ 'publi24\.ro/anunturi/' AND u !~ '/anunt/')
    OR (u ~ 'olx\.ro' AND u !~ '/d/oferta/');

  -- Non-listings
  IF t ~ '\{[^}]*:[^}]*;?\s*\}' OR t ~ '^\s*\.css-' OR t ~* '<\s*/?\s*(div|span|style|script|html|a|img|p)\b' THEN
    junk := array_append(junk, 'css_html_title');
  END IF;
  IF length(tn) <= 40 AND (tn ~ '^(youtube|roblox|bing|outlook|facebook|google|instagram|tiktok|linkedin|gmail|yahoo|microsoft|cudominer|sign in|log in|login)([^a-z].*)?$'
       OR tn ~ '^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(ro|com|eu|net|org|io|info)$') THEN
    junk := array_append(junk, 'site_name_title');
  END IF;
  IF is_search AND NOT is_detail THEN junk := array_append(junk, 'search_results_url'); END IF;
  IF tn ~ '(anunturi, oferte, preturi|anunturi gratuite - olx|\| storia\.ro$|- publi24\.ro$|• olx\.ro$)'
     OR tn ~ '^(apartamente|garsoniere|case|imobile|proprietati)( (cu )?[0-9] camere)? de (vanzare|inchiriat)' THEN
    IF is_detail THEN flags := array_append(flags, 'generic_title_on_detail_url');
    ELSE junk := array_append(junk, 'results_page_title'); END IF;
  END IF;
  IF u ~ '\.pdf($|[?#])' OR tn ~ '(^|[^a-z])(hcl|hotararea consiliului)([^a-z]|$)' THEN
    junk := array_append(junk, 'pdf_or_hcl');
  END IF;
  IF cat = 'vanzare' AND tn ~ '^(vand |vanzare |de vanzare |ofer |proprietar vand )?(teren|parcela|lot de)' THEN
    IF tn ~ '(apartament|garsonier|casa|vila|duplex)' THEN flags := array_append(flags, 'land_or_house_ambiguous');
    ELSE junk := array_append(junk, 'land_in_apartment_sale'); END IF;
  END IF;

  -- Plausibility ranges per category
  IF cat = 'inchiriere' THEN pmin := 100; pmax := 10000; qmin := 1; qmax := 80;
  ELSIF cat = 'hotelier' THEN pmin := 10; pmax := 20000; qmin := NULL; qmax := NULL;
  ELSE pmin := 10000; pmax := 3000000; smin := 12; qmin := 300; qmax := 8000; END IF;

  IF NEW.price IS NOT NULL AND NEW.size IS NOT NULL AND abs(NEW.price - NEW.size) < 1 THEN
    PERFORM public._pq_log(b, NEW.id, 'price', NEW.price::text, NULL, 'size_equals_price');
    PERFORM public._pq_log(b, NEW.id, 'size', NEW.size::text, NULL, 'size_equals_price');
    NEW.price := NULL; NEW.size := NULL; flags := array_append(flags, 'size_equals_price');
  END IF;
  IF NEW.price IS NOT NULL AND (NEW.price < pmin OR NEW.price > pmax) THEN
    v := CASE WHEN cat = 'vanzare' AND NEW.price BETWEEN 300 AND 8000 THEN 'price_looks_per_sqm' ELSE 'price_out_of_range' END;
    PERFORM public._pq_log(b, NEW.id, 'price', NEW.price::text, NULL, v);
    NEW.price := NULL; flags := array_append(flags, v);
  END IF;
  IF NEW.size IS NOT NULL AND NEW.rooms IS NOT NULL AND NEW.size <= 10 AND NEW.size = NEW.rooms THEN
    PERFORM public._pq_log(b, NEW.id, 'size', NEW.size::text, NULL, 'size_equals_rooms');
    NEW.size := NULL; flags := array_append(flags, 'size_equals_rooms');
  END IF;
  IF NEW.size IS NOT NULL AND (NEW.size < smin OR NEW.size > smax) THEN
    PERFORM public._pq_log(b, NEW.id, 'size', NEW.size::text, NULL, 'size_out_of_range');
    NEW.size := NULL; flags := array_append(flags, 'size_out_of_range');
  END IF;
  IF NEW.size IS NOT NULL AND NEW.size > 300 AND cat <> 'hotelier' AND tn ~ '(apartament|garsonier|camere)' AND tn !~ '(casa|vila|cladire|imobil)' THEN
    flags := array_append(flags, 'size_large_for_apartment');
  END IF;
  IF NEW.rooms IS NOT NULL AND (NEW.rooms < 1 OR NEW.rooms > 15) THEN
    PERFORM public._pq_log(b, NEW.id, 'rooms', NEW.rooms::text, NULL, 'rooms_out_of_range');
    NEW.rooms := NULL; flags := array_append(flags, 'rooms_out_of_range');
  END IF;

  -- price_per_sqm only from plausible price and size
  nppsqm := NULL;
  IF qmin IS NOT NULL AND NEW.price IS NOT NULL AND NEW.size IS NOT NULL AND NEW.size > 0
     AND coalesce(upper(NEW.currency), 'EUR') IN ('EUR', '€') THEN
    nppsqm := round(NEW.price / NEW.size);
    IF nppsqm < qmin OR nppsqm > qmax THEN nppsqm := NULL; flags := array_append(flags, 'ppsqm_out_of_range'); END IF;
  END IF;
  IF NEW.price_per_sqm IS DISTINCT FROM nppsqm THEN
    PERFORM public._pq_log(b, NEW.id, 'price_per_sqm', NEW.price_per_sqm::text, nppsqm::text,
      CASE WHEN nppsqm IS NULL THEN 'ppsqm_nulled' ELSE 'ppsqm_recalculated' END);
    NEW.price_per_sqm := nppsqm;
  END IF;

  -- Zone and location
  v := public.prospect_canonical_zone(NEW.zone);
  IF v IS DISTINCT FROM NEW.zone THEN
    PERFORM public._pq_log(b, NEW.id, 'zone', NEW.zone, v, 'zone_alias');
    NEW.zone := v;
  END IF;
  IF NEW.zone IS NULL THEN flags := array_append(flags, 'zone_unknown'); END IF;
  v := public.prospect_clean_location(NEW.location);
  IF v IS DISTINCT FROM NEW.location THEN
    PERFORM public._pq_log(b, NEW.id, 'location', NEW.location, v, 'location_markdown_url');
    NEW.location := v;
  END IF;

  -- Dedup key for every row where it can be computed
  IF NEW.dedup_key IS NULL THEN
    IF NEW.phone_normalized IS NOT NULL AND length(NEW.phone_normalized) >= 8 THEN
      NEW.dedup_key := NEW.phone_normalized || '|' || public.normalize_zone_key(NEW.zone, NEW.location)
        || '|' || coalesce(NEW.rooms::text, '0') || '|' || coalesce(((round(NEW.size / 5.0))::int * 5)::text, '0');
    ELSIF cardinality(junk) = 0 AND length(tn) >= 10 AND NEW.price IS NOT NULL AND NEW.size IS NOT NULL THEN
      NEW.dedup_key := 't|' || cat || '|' || md5(regexp_replace(tn, '[^a-z0-9]+', '', 'g'))
        || '|' || round(NEW.price)::text || '|' || ((round(NEW.size / 5.0))::int * 5)::text;
    END IF;
    IF NEW.dedup_key IS NOT NULL THEN
      PERFORM public._pq_log(b, NEW.id, 'dedup_key', NULL, NEW.dedup_key, 'dedup_key_computed');
    END IF;
  END IF;

  IF NEW.duplicate_of IS NOT NULL AND NEW.duplicate_of <> NEW.id THEN flags := array_append(flags, 'duplicate'); END IF;
  IF seen < now() - interval '90 days' THEN flags := array_append(flags, 'stale_90d'); END IF;

  st := CASE
    WHEN cardinality(junk) > 0 THEN 'junk'
    WHEN 'duplicate' = ANY (flags) THEN 'duplicate'
    WHEN 'stale_90d' = ANY (flags) THEN 'stale'
    WHEN flags && ARRAY['generic_title_on_detail_url','land_or_house_ambiguous','size_large_for_apartment','ppsqm_out_of_range',
                        'size_equals_price','price_looks_per_sqm','price_out_of_range','size_equals_rooms','size_out_of_range'] THEN 'review'
    WHEN NEW.price IS NULL OR NEW.size IS NULL OR NEW.zone IS NULL THEN 'incomplete'
    ELSE 'ok' END;

  -- Revert an earlier automatic transition when its cause disappeared
  IF prev IS NOT NULL AND NEW.lifecycle_status::text = (prev->>'set_to')
     AND ((prev->>'by') = 'stale' AND st NOT IN ('stale','junk','duplicate')
       OR (prev->>'by') IN ('junk','duplicate') AND st NOT IN ('junk','duplicate')) THEN
    PERFORM public._pq_log(b, NEW.id, 'lifecycle_status', NEW.lifecycle_status::text, prev->>'lifecycle_status', 'auto_revert_' || (prev->>'by'));
    PERFORM public._pq_log(b, NEW.id, 'is_active', NEW.is_active::text, prev->>'is_active', 'auto_revert_' || (prev->>'by'));
    NEW.lifecycle_status := (prev->>'lifecycle_status')::public.lead_lifecycle_status;
    NEW.is_active := (prev->>'is_active')::boolean;
    IF NEW.rejection_reason LIKE 'data_quality:%' THEN NEW.rejection_reason := prev->>'rejection_reason'; END IF;
    NEW.quality_prev_state := NULL; prev := NULL;
  END IF;

  -- Automatic exclusion, never over a human CRM state
  IF NOT human AND prev IS NULL THEN
    IF st IN ('junk','duplicate') AND NEW.lifecycle_status::text IN ('new','to_review','scoring','failed') THEN
      NEW.quality_prev_state := jsonb_build_object('by', st, 'set_to', 'rejected', 'lifecycle_status', NEW.lifecycle_status::text,
        'is_active', NEW.is_active, 'rejection_reason', NEW.rejection_reason, 'at', now(), 'batch', b);
      PERFORM public._pq_log(b, NEW.id, 'lifecycle_status', NEW.lifecycle_status::text, 'rejected', st);
      PERFORM public._pq_log(b, NEW.id, 'is_active', NEW.is_active::text, 'false', st);
      NEW.lifecycle_status := 'rejected'::public.lead_lifecycle_status;
      NEW.is_active := false;
      IF NEW.rejection_reason IS NULL THEN
        NEW.rejection_reason := 'data_quality:' || coalesce(junk[1], 'duplicate');
      END IF;
    ELSIF st = 'stale' AND NEW.lifecycle_status::text IN ('new','to_review','scoring') THEN
      NEW.quality_prev_state := jsonb_build_object('by', 'stale', 'set_to', 'expired', 'lifecycle_status', NEW.lifecycle_status::text,
        'is_active', NEW.is_active, 'rejection_reason', NEW.rejection_reason, 'at', now(), 'batch', b);
      PERFORM public._pq_log(b, NEW.id, 'lifecycle_status', NEW.lifecycle_status::text, 'expired', 'stale_90d');
      PERFORM public._pq_log(b, NEW.id, 'is_active', NEW.is_active::text, 'false', 'stale_90d');
      NEW.lifecycle_status := 'expired'::public.lead_lifecycle_status;
      NEW.is_active := false;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' AND st = 'review' AND NEW.lifecycle_status::text = 'new' THEN
    NEW.lifecycle_status := 'to_review'::public.lead_lifecycle_status;
  END IF;

  flags := junk || flags;
  IF NEW.data_quality_status IS DISTINCT FROM st THEN
    PERFORM public._pq_log(b, NEW.id, 'data_quality_status', NEW.data_quality_status, st, array_to_string(flags, ','));
  END IF;
  NEW.data_quality_status := st;
  NEW.data_quality_flags := flags;
  NEW.median_eligible := st = 'ok' AND NEW.lifecycle_status::text NOT IN ('expired','rejected','failed')
    AND NEW.price_per_sqm IS NOT NULL AND NEW.zone IS NOT NULL;
  NEW.data_quality_checked_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS zzz_prospect_data_quality ON public.prospect_listings;
CREATE TRIGGER zzz_prospect_data_quality BEFORE INSERT OR UPDATE ON public.prospect_listings
  FOR EACH ROW EXECUTE FUNCTION public.prospect_data_quality();

-- 7. Metrics, batch passes, dedup, revert
CREATE OR REPLACE FUNCTION public.prospect_data_quality_metrics()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'total', count(*),
    'by_category', (SELECT jsonb_object_agg(c, n) FROM (SELECT category::text c, count(*) n FROM prospect_listings GROUP BY 1) x),
    'by_lifecycle', (SELECT jsonb_object_agg(c, n) FROM (SELECT lifecycle_status::text c, count(*) n FROM prospect_listings GROUP BY 1) x),
    'by_quality', (SELECT jsonb_object_agg(coalesce(c,'null'), n) FROM (SELECT data_quality_status c, count(*) n FROM prospect_listings GROUP BY 1) x),
    'is_active', count(*) FILTER (WHERE is_active),
    'seen_7d', count(*) FILTER (WHERE coalesce(last_seen_at, scraped_at) > now() - interval '7 days'),
    'seen_30d', count(*) FILTER (WHERE coalesce(last_seen_at, scraped_at) > now() - interval '30 days'),
    'not_seen_90d_live', count(*) FILTER (WHERE coalesce(last_seen_at, scraped_at) < now() - interval '90 days' AND lifecycle_status <> 'expired'),
    'no_price', count(*) FILTER (WHERE price IS NULL),
    'no_size', count(*) FILTER (WHERE size IS NULL),
    'no_zone', count(*) FILTER (WHERE zone IS NULL OR zone = ''),
    'price_per_sqm_set', count(*) FILTER (WHERE price_per_sqm IS NOT NULL),
    'max_price', max(price), 'max_ppsqm', max(price_per_sqm),
    'dedup_key_set', count(*) FILTER (WHERE dedup_key IS NOT NULL),
    'duplicate_of_live', count(*) FILTER (WHERE duplicate_of IS NOT NULL AND lifecycle_status NOT IN ('expired','rejected','failed')),
    'sale_live', count(*) FILTER (WHERE category = 'vanzare' AND lifecycle_status <> 'expired'),
    'sale_live_price_size', count(*) FILTER (WHERE category = 'vanzare' AND lifecycle_status <> 'expired' AND price IS NOT NULL AND size IS NOT NULL),
    'sale_live_price_size_zone', count(*) FILTER (WHERE category = 'vanzare' AND lifecycle_status <> 'expired' AND price IS NOT NULL AND size IS NOT NULL AND zone IS NOT NULL),
    'median_eligible', count(*) FILTER (WHERE median_eligible),
    'median_eligible_sale', count(*) FILTER (WHERE median_eligible AND category = 'vanzare')
  ) FROM prospect_listings
$$;
REVOKE EXECUTE ON FUNCTION public.prospect_data_quality_metrics() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prospect_mark_duplicates(p_batch text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  PERFORM set_config('app.quality_batch', p_batch, true);
  WITH ranked AS (
    SELECT id, dedup_key,
      first_value(id) OVER w AS keeper,
      row_number() OVER w AS rn
    FROM prospect_listings
    WHERE dedup_key IS NOT NULL AND coalesce(data_quality_status, '') <> 'junk'
      AND lifecycle_status NOT IN ('expired','rejected')
    WINDOW w AS (PARTITION BY dedup_key ORDER BY
      (lifecycle_status::text IN ('interested','callback','posted','calling','pending_credentials')) DESC,
      ((price IS NOT NULL)::int + (size IS NOT NULL)::int + (zone IS NOT NULL)::int + (phone_normalized IS NOT NULL)::int
        + (coalesce(cardinality(images), 0) > 0)::int) DESC,
      coalesce(last_seen_at, scraped_at) DESC NULLS LAST, created_at DESC, id)
  ), todo AS (
    SELECT r.id, r.keeper FROM ranked r JOIN prospect_listings p ON p.id = r.id
    WHERE r.rn > 1 AND p.duplicate_of IS NULL
      AND p.lifecycle_status::text NOT IN ('interested','callback','posted','calling','pending_credentials')
  ), logged AS (
    INSERT INTO prospect_data_cleanup_log (batch_id, listing_id, field, old_value, new_value, rule)
    SELECT p_batch, id, 'duplicate_of', NULL, keeper::text, 'dedup_same_key' FROM todo RETURNING listing_id
  )
  UPDATE prospect_listings p SET duplicate_of = t.keeper FROM todo t WHERE p.id = t.id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.prospect_mark_duplicates(text) FROM PUBLIC, anon, authenticated;

-- Re-evaluates rows (all, or only those whose freshness changed). Idempotent.
CREATE OR REPLACE FUNCTION public.prospect_refresh_data_quality(p_batch text, p_all boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  PERFORM set_config('app.quality_batch', p_batch, true);
  UPDATE prospect_listings SET data_quality_checked_at = now()
   WHERE p_all
      OR data_quality_status IS NULL
      OR (data_quality_status <> 'stale' AND coalesce(last_seen_at, scraped_at, created_at) < now() - interval '90 days')
      OR (data_quality_status = 'stale' AND coalesce(last_seen_at, scraped_at, created_at) >= now() - interval '90 days');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.prospect_refresh_data_quality(text, boolean) FROM PUBLIC, anon, authenticated;

-- Restores the original values of a batch (whitelisted fields only).
CREATE OR REPLACE FUNCTION public.prospect_revert_cleanup_batch(p_batch text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  PERFORM set_config('app.quality_bypass', 'on', true);
  FOR r IN SELECT * FROM prospect_data_cleanup_log WHERE batch_id = p_batch AND reverted_at IS NULL ORDER BY id DESC LOOP
    IF r.field NOT IN ('price','size','rooms','price_per_sqm','zone','location','dedup_key','duplicate_of','lifecycle_status','is_active','data_quality_status') THEN CONTINUE; END IF;
    EXECUTE format('UPDATE public.prospect_listings SET %1$I = (jsonb_populate_record(NULL::public.prospect_listings, jsonb_build_object(%1$L, $1))).%1$I WHERE id = $2', r.field)
      USING r.old_value, r.listing_id;
    UPDATE prospect_data_cleanup_log SET reverted_at = now() WHERE id = r.id;
    n := n + 1;
  END LOOP;
  UPDATE prospect_listings SET quality_prev_state = NULL WHERE quality_prev_state->>'batch' = p_batch;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.prospect_revert_cleanup_batch(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prospect_revert_cleanup_batch(text) TO authenticated, service_role;

-- 8. Medians only from clean rows, minimum 10, auditable n
CREATE OR REPLACE FUNCTION public.get_calculator_sale_benchmark(p_zone text, p_rooms integer DEFAULT NULL::integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_pattern text; v_zones text[];
  v_rooms integer := CASE WHEN p_rooms BETWEEN 1 AND 3 THEN p_rooms ELSE NULL END;
  v_med numeric; v_n integer; v_best integer := 0; v_idx record;
  c_min_sample constant integer := 10;
BEGIN
  IF p_zone IS NULL OR length(p_zone) > 40 THEN RETURN NULL; END IF;
  v_pattern := CASE p_zone
    WHEN 'monarch' THEN 'monarch' WHEN 'nordone' THEN 'nord\s*one' WHEN 'city-of-mara' THEN 'city of mara'
    WHEN 'paltim' THEN 'paltim' WHEN 'ring-residence' THEN 'ring\s*residence' WHEN 'denya-forest' THEN 'denya'
    WHEN 'fructus' THEN 'fructus' WHEN 'ateneo' THEN 'ateneo' WHEN 'future-residence' THEN 'future\s*residence'
    WHEN 'alenia' THEN 'alenia' WHEN 'xcity' THEN 'x\s*-?\s*city' WHEN 'vivalia' THEN 'vivalia' WHEN 'torontalului' THEN 'torontal'
    ELSE NULL END;
  v_zones := CASE p_zone
    WHEN 'central' THEN ARRAY['Centru','Cetate','Iosefin','Elisabetin','Fabric']
    WHEN 'torontalului' THEN ARRAY['Torontalului']
    WHEN 'complex-studentesc' THEN ARRAY['Complexul Studențesc','Complex Studențesc']
    ELSE NULL END;
  IF p_zone NOT IN ('monarch','nordone','city-of-mara','paltim','ring-residence','denya-forest','fructus','ateneo','future-residence','alenia','xcity','vivalia','central','torontalului','complex-studentesc','alta-zona') THEN
    RETURN NULL;
  END IF;
  FOR i IN 1..2 LOOP
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY pl.price_per_sqm), count(*) INTO v_med, v_n
      FROM public.prospect_listings pl
     WHERE pl.category = 'vanzare' AND pl.median_eligible
       AND (i = 2 OR v_rooms IS NULL OR (CASE WHEN v_rooms = 3 THEN pl.rooms >= 3 ELSE pl.rooms = v_rooms END))
       AND (p_zone = 'alta-zona' OR (v_zones IS NOT NULL AND pl.zone = ANY (v_zones))
            OR (v_pattern IS NOT NULL AND concat_ws(' ', pl.title, pl.enriched_title) ~* v_pattern));
    v_best := greatest(v_best, coalesce(v_n, 0));
    IF v_n >= c_min_sample THEN
      RETURN jsonb_build_object('eur_sqm', round(v_med), 'sample', v_n, 'tier', 'listings', 'rooms_matched', i = 1 AND v_rooms IS NOT NULL, 'min_sample', c_min_sample);
    END IF;
    EXIT WHEN v_rooms IS NULL;
  END LOOP;
  SELECT mi.sale_eur_sqm, mi.source, mi.period_month INTO v_idx
    FROM public.timisoara_market_indices mi
   WHERE mi.zone_key = p_zone AND mi.sale_eur_sqm IS NOT NULL AND mi.rooms IN (coalesce(v_rooms, 0), 0)
   ORDER BY (mi.rooms = coalesce(v_rooms, 0)) DESC, mi.period_month DESC LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('eur_sqm', round(v_idx.sale_eur_sqm), 'tier', 'index', 'source', v_idx.source, 'period', v_idx.period_month,
      'collected_sample', v_best, 'min_sample', c_min_sample);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_neighborhood_sale_benchmark(p_slug text, p_rooms integer DEFAULT NULL::integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_zones text[];
  v_rooms integer := CASE WHEN p_rooms BETWEEN 1 AND 3 THEN p_rooms ELSE NULL END;
  v_med numeric; v_n integer;
  c_min_sample constant integer := 10;
BEGIN
  IF p_slug IS NULL OR length(p_slug) > 40 THEN RETURN NULL; END IF;
  v_zones := CASE p_slug
    WHEN 'circumvalatiunii' THEN ARRAY['Circumvalațiunii']
    WHEN 'zona-girocului' THEN ARRAY['Girocului']
    WHEN 'zona-aradului' THEN ARRAY['Aradului']
    WHEN 'sagului' THEN ARRAY['Calea Șagului']
    WHEN 'calea-lipovei' THEN ARRAY['Lipovei']
    WHEN 'complex-studentesc' THEN ARRAY['Complex Studențesc']
    WHEN 'iosefin' THEN ARRAY['Iosefin']
    WHEN 'elisabetin' THEN ARRAY['Elisabetin']
    WHEN 'dumbravita' THEN ARRAY['Dumbrăvița']
    WHEN 'giroc' THEN ARRAY['Giroc']
    WHEN 'spitalul-judetean' THEN ARRAY['Spitalul Județean']
    ELSE NULL END;
  IF v_zones IS NULL THEN RETURN NULL; END IF;
  FOR i IN 1..2 LOOP
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY pl.price_per_sqm), count(*) INTO v_med, v_n
      FROM public.prospect_listings pl
     WHERE pl.category = 'vanzare' AND pl.median_eligible AND pl.zone = ANY (v_zones)
       AND (i = 2 OR v_rooms IS NULL OR (CASE WHEN v_rooms = 3 THEN pl.rooms >= 3 ELSE pl.rooms = v_rooms END));
    IF v_n >= c_min_sample THEN
      RETURN jsonb_build_object('eur_sqm', round(v_med), 'sample', v_n, 'tier', 'listings', 'min_sample', c_min_sample);
    END IF;
    EXIT WHEN v_rooms IS NULL;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- Internal audit report: n and median source per zone
CREATE OR REPLACE FUNCTION public.admin_zone_median_report()
RETURNS TABLE (zone text, clean_n integer, collected_median_eur_sqm numeric, source text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
  RETURN QUERY
  SELECT pl.zone, count(*)::int,
         CASE WHEN count(*) >= 10 THEN round(percentile_cont(0.5) WITHIN GROUP (ORDER BY pl.price_per_sqm)::numeric) END,
         CASE WHEN count(*) >= 10 THEN 'colectată (n≥10)' ELSE 'indice extern timisoara_market_indices (n<10)' END
    FROM prospect_listings pl
   WHERE pl.category = 'vanzare' AND pl.median_eligible
   GROUP BY pl.zone ORDER BY count(*) DESC;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_zone_median_report() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_zone_median_report() TO authenticated, service_role;
