REVOKE ALL ON FUNCTION public.get_cron_reconcile_secret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_cron_reconcile_secret() TO service_role;
REVOKE ALL ON FUNCTION public.check_and_award_badges(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_award_badges(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.cleanup_capi_delivery_log() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_capi_delivery_log() TO service_role;