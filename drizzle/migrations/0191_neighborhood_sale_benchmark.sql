CREATE OR REPLACE FUNCTION public.get_neighborhood_sale_benchmark(p_slug text, p_rooms integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_zones text[];
  v_rooms integer := CASE WHEN p_rooms BETWEEN 1 AND 3 THEN p_rooms ELSE NULL END;
  v_med numeric;
  v_n integer;
  c_min_sample constant integer := 5;
BEGIN
  IF p_slug IS NULL OR length(p_slug) > 40 THEN RETURN NULL; END IF;
  v_zones := CASE p_slug
    WHEN 'circumvalatiunii' THEN ARRAY['Circumvalațiunii']
    WHEN 'zona-girocului' THEN ARRAY['Girocului']
    WHEN 'zona-aradului' THEN ARRAY['Aradului']
    WHEN 'sagului' THEN ARRAY['Calea Șagului','Șagului']
    WHEN 'calea-lipovei' THEN ARRAY['Lipovei','Calea Lipovei']
    WHEN 'complex-studentesc' THEN ARRAY['Complexul Studențesc','Complex Studențesc']
    WHEN 'iosefin' THEN ARRAY['Iosefin']
    WHEN 'elisabetin' THEN ARRAY['Elisabetin']
    WHEN 'dumbravita' THEN ARRAY['Dumbrăvița']
    WHEN 'giroc' THEN ARRAY['Giroc']
    WHEN 'spitalul-judetean' THEN ARRAY['Spitalul Județean']
    ELSE NULL END;
  IF v_zones IS NULL THEN RETURN NULL; END IF;

  FOR i IN 1..2 LOOP
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY pl.price_per_sqm), count(*)
      INTO v_med, v_n
      FROM public.prospect_listings pl
     WHERE pl.category = 'vanzare'
       AND pl.price_per_sqm BETWEEN 300 AND 6000
       AND coalesce(pl.last_seen_at, pl.created_at) > now() - interval '180 days'
       AND pl.zone = ANY (v_zones)
       AND (i = 2 OR v_rooms IS NULL OR (CASE WHEN v_rooms = 3 THEN pl.rooms >= 3 ELSE pl.rooms = v_rooms END));
    IF v_n >= c_min_sample THEN
      RETURN jsonb_build_object('eur_sqm', round(v_med), 'sample', v_n, 'tier', 'listings');
    END IF;
    EXIT WHEN v_rooms IS NULL;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.get_neighborhood_sale_benchmark(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_neighborhood_sale_benchmark(text, integer) TO anon, authenticated, service_role;