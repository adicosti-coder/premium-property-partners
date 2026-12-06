REVOKE EXECUTE ON FUNCTION public.wa_assign_agent(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_email(text,bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seo_release_audit_lock(text,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.listing_import_record_review(text,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_assign_agent(uuid), public.delete_email(text,bigint), public.seo_release_audit_lock(text,text), public.listing_import_record_review(text,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.record_verified_article_view(p_article_id uuid, p_view_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
  IF p_view_key IS NULL OR p_view_key !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_article_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.blog_articles WHERE id=p_article_id AND is_published) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.blog_article_views WHERE article_id=p_article_id AND session_id=p_view_key) THEN RETURN false; END IF;
  IF (SELECT count(*) FROM public.blog_article_views WHERE article_id=p_article_id AND viewed_at > now()-interval '1 hour') >= 100 THEN RETURN false; END IF;
  INSERT INTO public.blog_article_views(article_id,session_id,user_id) VALUES (p_article_id,p_view_key,NULL);
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_verified_article_view(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_article_view(uuid,text) TO service_role;
REVOKE INSERT ON public.blog_article_views FROM anon, authenticated;
GRANT ALL ON public.blog_article_views TO service_role;
DROP POLICY IF EXISTS "Public can record valid article views" ON public.blog_article_views;