DROP POLICY IF EXISTS "Admins can manage scraper keywords" ON public.scraper_search_keywords;
DROP POLICY IF EXISTS "Admins can read scraper search keywords" ON public.scraper_search_keywords;
CREATE POLICY "Verified admins manage scraper keywords"
  ON public.scraper_search_keywords
  FOR ALL TO authenticated
  USING (public.has_valid_admin_mfa())
  WITH CHECK (public.has_valid_admin_mfa());

REVOKE UPDATE ON public.admin_email_failures FROM authenticated, anon;
GRANT UPDATE (acknowledged_at) ON public.admin_email_failures TO authenticated;