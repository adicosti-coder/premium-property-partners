REVOKE EXECUTE ON FUNCTION public.increment_keyword_unique_leads(uuid,int4) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.read_email_batch(text,integer,integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.move_to_dlq(text,text,bigint,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_voice_call_result(uuid,text,text,bool) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_keyword_outcome(text,text,int4) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_old_e2e_runs() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.mark_prospect_invalid_number(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_keyword_unique_leads(uuid,int4) TO service_role;
GRANT EXECUTE ON FUNCTION public.read_email_batch(text,integer,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.move_to_dlq(text,text,bigint,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.process_voice_call_result(uuid,text,text,bool) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_keyword_outcome(text,text,int4) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_old_e2e_runs() TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_prospect_invalid_number(uuid,text) TO service_role;

DROP POLICY IF EXISTS "Admins can manage scraper leads" ON public.scraper_leads_archive_2026;
DROP POLICY IF EXISTS "Admins can manage scraper leads archive" ON public.scraper_leads_archive_2026;
DROP POLICY IF EXISTS "Admins can read scraper leads archive" ON public.scraper_leads_archive_2026;
DROP POLICY IF EXISTS "archive_admin_read_only" ON public.scraper_leads_archive_2026;
CREATE POLICY "Verified admins can manage scraper leads archive" ON public.scraper_leads_archive_2026
  FOR ALL TO authenticated
  USING ((select public.has_valid_admin_mfa()))
  WITH CHECK ((select public.has_valid_admin_mfa()));