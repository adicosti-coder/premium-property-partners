CREATE OR REPLACE FUNCTION public.submit_analysis_lead(p_name text, p_phone text, p_email text, p_property_type text, p_property_area numeric DEFAULT 0, p_message text DEFAULT NULL::text, p_simulation jsonb DEFAULT NULL::jsonb, p_source text DEFAULT 'analiza_proprietate'::text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\s', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text;
BEGIN
  IF length(v_name) < 2 OR length(v_name) > 100 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF length(v_phone) < 6 OR length(v_phone) > 30 THEN RAISE EXCEPTION 'invalid_phone'; END IF;
  IF v_email <> '' AND v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
  -- A matching phone is not proof of ownership; never return its capability.
  IF EXISTS (SELECT 1 FROM public.leads WHERE regexp_replace(whatsapp_number, '\s', '', 'g') = v_phone AND created_at > now() - interval '30 days') THEN
    RETURN gen_random_uuid()::text;
  END IF;
  INSERT INTO public.leads (name, whatsapp_number, email, property_type, property_area, message, source, simulation_data)
  VALUES (left(v_name,100), v_phone, nullif(v_email,''), left(coalesce(nullif(btrim(coalesce(p_property_type,'')),''),'apartament'),50), greatest(0,coalesce(p_property_area,0)), left(coalesce(p_message,''),2000), left(coalesce(p_source,'analiza_proprietate'),60), p_simulation)
  RETURNING status_token INTO v_token;
  -- Concurrent duplicates may be merged by the existing dedupe trigger.
  RETURN coalesce(v_token, gen_random_uuid()::text);
END; $$;
REVOKE EXECUTE ON FUNCTION public.auto_publish_scheduled_articles() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_publish_scheduled_articles() TO service_role;
ALTER TABLE public.poi_import_events ADD COLUMN IF NOT EXISTS verified_import boolean NOT NULL DEFAULT false;
REVOKE INSERT ON public.poi_import_events FROM anon, authenticated;
DROP POLICY IF EXISTS "Public can record valid POI import events" ON public.poi_import_events;
CREATE OR REPLACE FUNCTION public.claim_verified_poi_import(p_share_code text, p_importer uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link public.shared_poi_links%ROWTYPE;
  v_count integer;
  v_total integer;
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_link FROM public.shared_poi_links WHERE share_code=p_share_code FOR UPDATE;
  IF NOT FOUND OR p_importer IS NULL OR v_link.user_id=p_importer THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.poi_import_events WHERE shared_link_id=v_link.id AND imported_by=p_importer AND verified_import) THEN RETURN NULL; END IF;
  SELECT count(DISTINCT f.poi_id)::integer INTO v_count FROM public.poi_favorites f
    WHERE f.user_id=p_importer AND f.poi_id=ANY(v_link.poi_ids) AND f.created_at>=now()-interval '5 minutes';
  IF v_count=0 THEN RETURN NULL; END IF;
  IF (SELECT count(*) FROM public.poi_import_events WHERE shared_link_id=v_link.id AND verified_import AND created_at>=now()-interval '1 hour') >= 5 THEN RETURN NULL; END IF;
  INSERT INTO public.poi_import_events(shared_link_id,imported_by,imported_count,verified_import) VALUES(v_link.id,p_importer,v_count,true);
  SELECT count(DISTINCT imported_by)::integer INTO v_total FROM public.poi_import_events WHERE shared_link_id=v_link.id AND verified_import AND imported_by<>v_link.user_id;
  UPDATE public.shared_poi_links SET import_count=v_total,last_imported_at=now() WHERE id=v_link.id;
  RETURN jsonb_build_object('user_id',v_link.user_id,'imported_count',v_count,'import_count',v_total);
END; $$;
REVOKE EXECUTE ON FUNCTION public.claim_verified_poi_import(text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_verified_poi_import(text,uuid) TO service_role;