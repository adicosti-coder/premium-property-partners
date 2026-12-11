-- Owner decision 11 dec 2026: Aradului / zona-aradului unify to 'Calea Aradului'. Centru and Cetate stay distinct.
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
    WHEN 'aradului' THEN 'Calea Aradului' WHEN 'calea aradului' THEN 'Calea Aradului'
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
    RETURN CASE z WHEN 'Mosnița' THEN 'Moșnița' WHEN 'Complexul Studențesc' THEN 'Complex Studențesc' WHEN 'Aradului' THEN 'Calea Aradului' ELSE z END;
  END IF;
  RETURN btrim(p);
END $$;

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
    WHEN 'zona-aradului' THEN ARRAY['Calea Aradului']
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

