CREATE OR REPLACE FUNCTION public.increment_article_view_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.blog_article_views v
             WHERE v.article_id = NEW.article_id AND v.session_id = NEW.session_id AND v.id <> NEW.id) THEN
    RETURN NEW;
  END IF;
  IF (SELECT count(*) FROM public.blog_article_views v
      WHERE v.article_id = NEW.article_id AND v.viewed_at > now() - interval '1 hour') > 100 THEN
    RETURN NEW;
  END IF;
  UPDATE public.blog_articles SET view_count = view_count + 1
  WHERE id = NEW.article_id AND is_published;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.increment_article_view_count() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Public can record valid article views" ON public.blog_article_views;
CREATE POLICY "Public can record valid article views"
ON public.blog_article_views FOR INSERT TO anon, authenticated
WITH CHECK (
  article_id IS NOT NULL AND session_id IS NOT NULL
  AND length(session_id) BETWEEN 8 AND 128
  AND (user_id IS NULL OR user_id = auth.uid())
  AND EXISTS (SELECT 1 FROM public.blog_articles a WHERE a.id = article_id AND a.is_published)
);

CREATE OR REPLACE FUNCTION public.guard_phone_fetch_counter()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old_n int; new_n int;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'super_admin') THEN RETURN NEW; END IF;
  old_n := coalesce(array_length(regexp_split_to_array(coalesce(OLD.admin_notes,''), '\[fetch-phone'),1),1) - 1;
  new_n := coalesce(array_length(regexp_split_to_array(coalesce(NEW.admin_notes,''), '\[fetch-phone'),1),1) - 1;
  IF new_n < old_n THEN
    RAISE EXCEPTION 'Doar super-adminii pot reseta încercările de preluare telefon' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_phone_fetch_counter() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_phone_fetch_counter ON public.prospect_listings;
CREATE TRIGGER trg_guard_phone_fetch_counter
BEFORE UPDATE OF admin_notes ON public.prospect_listings
FOR EACH ROW EXECUTE FUNCTION public.guard_phone_fetch_counter();