-- Owner policy (13 Dec 2026): only private owners. Agency listings are excluded from the
-- catalogue, the human moderation queue and medians; reversible through prospect_data_cleanup_log.
CREATE OR REPLACE FUNCTION public.prospect_agency_excluded(p public.prospect_listings)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT p.private_confirmed_at IS NULL
     AND coalesce(p.seller_type, '') <> 'privat'
     AND (coalesce(p.seller_type, '') IN ('agentie', 'agency')
       OR (p.phone_normalized IS NOT NULL
           AND EXISTS (SELECT 1 FROM public.agency_blocklist b WHERE b.phone_normalized = p.phone_normalized)
           AND NOT EXISTS (SELECT 1 FROM public.agency_whitelist w WHERE w.phone_normalized = p.phone_normalized)))
$function$;
REVOKE ALL ON FUNCTION public.prospect_agency_excluded(public.prospect_listings) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prospect_agency_excluded(public.prospect_listings) TO service_role;

CREATE OR REPLACE FUNCTION public.prospect_data_quality()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  is_agency boolean := false;
  agency_reason constant text := 'agenție — exclus din catalog';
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
  -- Owner policy 13 Dec 2026: agencies never enter the catalogue, the moderation queue or medians
  is_agency := public.prospect_agency_excluded(NEW);
  IF is_agency THEN flags := array_append(flags, 'agency_excluded'); END IF;

  st := CASE
    WHEN cardinality(junk) > 0 THEN 'junk'
    WHEN 'duplicate' = ANY (flags) THEN 'duplicate'
    WHEN 'stale_90d' = ANY (flags) THEN 'stale'
    WHEN is_agency THEN 'agency'
    WHEN flags && ARRAY['generic_title_on_detail_url','land_or_house_ambiguous','size_large_for_apartment','ppsqm_out_of_range',
                        'size_equals_price','price_looks_per_sqm','price_out_of_range','size_equals_rooms','size_out_of_range'] THEN 'review'
    WHEN NEW.price IS NULL OR NEW.size IS NULL OR NEW.zone IS NULL THEN 'incomplete'
    ELSE 'ok' END;

  -- Revert an earlier automatic transition when its cause disappeared
  IF prev IS NOT NULL AND NEW.lifecycle_status::text = (prev->>'set_to')
     AND ((prev->>'by') = 'stale' AND st NOT IN ('stale','junk','duplicate')
       OR (prev->>'by') IN ('junk','duplicate') AND st NOT IN ('junk','duplicate')
       OR (prev->>'by') = 'agency' AND st <> 'agency') THEN
    PERFORM public._pq_log(b, NEW.id, 'lifecycle_status', NEW.lifecycle_status::text, prev->>'lifecycle_status', 'auto_revert_' || (prev->>'by'));
    PERFORM public._pq_log(b, NEW.id, 'is_active', NEW.is_active::text, prev->>'is_active', 'auto_revert_' || (prev->>'by'));
    NEW.lifecycle_status := (prev->>'lifecycle_status')::public.lead_lifecycle_status;
    NEW.is_active := (prev->>'is_active')::boolean;
    IF NEW.rejection_reason LIKE 'data_quality:%' OR NEW.rejection_reason = agency_reason THEN NEW.rejection_reason := prev->>'rejection_reason'; END IF;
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
    ELSIF st = 'agency' AND NEW.lifecycle_status::text IN ('new','to_review','scoring') THEN
      NEW.quality_prev_state := jsonb_build_object('by', 'agency', 'set_to', 'rejected', 'lifecycle_status', NEW.lifecycle_status::text,
        'is_active', NEW.is_active, 'rejection_reason', NEW.rejection_reason, 'at', now(), 'batch', b);
      PERFORM public._pq_log(b, NEW.id, 'lifecycle_status', NEW.lifecycle_status::text, 'rejected', 'agency_excluded');
      PERFORM public._pq_log(b, NEW.id, 'is_active', NEW.is_active::text, 'false', 'agency_excluded');
      PERFORM public._pq_log(b, NEW.id, 'rejection_reason', NEW.rejection_reason, agency_reason, 'agency_excluded');
      NEW.lifecycle_status := 'rejected'::public.lead_lifecycle_status;
      NEW.is_active := false;
      NEW.rejection_reason := agency_reason;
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
END $function$;

CREATE OR REPLACE FUNCTION public.prospect_refresh_data_quality(p_batch text, p_all boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer;
BEGIN
  PERFORM set_config('app.quality_batch', p_batch, true);
  UPDATE prospect_listings p SET data_quality_checked_at = now()
   WHERE p_all
      OR public.prospect_agency_excluded(p) IS DISTINCT FROM ('agency_excluded' = ANY (coalesce(p.data_quality_flags, '{}')))
      OR data_quality_status IS NULL
      OR (data_quality_status <> 'stale' AND coalesce(last_seen_at, scraped_at, created_at) < now() - interval '90 days')
      OR (data_quality_status = 'stale' AND coalesce(last_seen_at, scraped_at, created_at) >= now() - interval '90 days');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.prospect_revert_cleanup_batch(p_batch text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; n integer := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  PERFORM set_config('app.quality_bypass', 'on', true);
  FOR r IN SELECT * FROM prospect_data_cleanup_log WHERE batch_id = p_batch AND reverted_at IS NULL ORDER BY id DESC LOOP
    IF r.field NOT IN ('price','size','rooms','price_per_sqm','zone','location','dedup_key','duplicate_of','lifecycle_status','is_active','data_quality_status','rejection_reason','do_not_call','do_not_call_at','do_not_call_reason','auto_blacklisted_at','auto_blacklist_reason') THEN CONTINUE; END IF;
    EXECUTE format('UPDATE public.prospect_listings SET %1$I = (jsonb_populate_record(NULL::public.prospect_listings, jsonb_build_object(%1$L, $1))).%1$I WHERE id = $2', r.field)
      USING r.old_value, r.listing_id;
    UPDATE prospect_data_cleanup_log SET reverted_at = now() WHERE id = r.id;
    n := n + 1;
  END LOOP;
  UPDATE prospect_listings SET quality_prev_state = NULL WHERE quality_prev_state->>'batch' = p_batch;
  RETURN n;
END $function$;

INSERT INTO public.prospect_data_quality_snapshots (batch_id, phase, metrics)
SELECT 'agency-policy-2026-12-13', 'before', public.prospect_data_quality_metrics() || jsonb_build_object(
  'moderation_queue', (SELECT count(*) FROM public.prospect_listings WHERE lifecycle_status IN ('new','to_review')),
  'moderation_queue_agency', (SELECT count(*) FROM public.prospect_listings p WHERE lifecycle_status IN ('new','to_review') AND public.prospect_agency_excluded(p)),
  'agency_excluded_rows', (SELECT count(*) FROM public.prospect_listings WHERE rejection_reason = 'agenție — exclus din catalog'),
  'agency_blocklist', (SELECT count(*) FROM public.agency_blocklist),
  'blacklist_proposals_pending', (SELECT count(*) FROM public.automation_approvals WHERE action_type = 'auto_blacklist_agency' AND status = 'pending'));

SELECT public.prospect_refresh_data_quality('agency-policy-2026-12-13', false);

INSERT INTO public.prospect_data_quality_snapshots (batch_id, phase, metrics)
SELECT 'agency-policy-2026-12-13', 'after', public.prospect_data_quality_metrics() || jsonb_build_object(
  'moderation_queue', (SELECT count(*) FROM public.prospect_listings WHERE lifecycle_status IN ('new','to_review')),
  'moderation_queue_agency', (SELECT count(*) FROM public.prospect_listings p WHERE lifecycle_status IN ('new','to_review') AND public.prospect_agency_excluded(p)),
  'agency_excluded_rows', (SELECT count(*) FROM public.prospect_listings WHERE rejection_reason = 'agenție — exclus din catalog'),
  'agency_blocklist', (SELECT count(*) FROM public.agency_blocklist),
  'blacklist_proposals_pending', (SELECT count(*) FROM public.automation_approvals WHERE action_type = 'auto_blacklist_agency' AND status = 'pending'));
