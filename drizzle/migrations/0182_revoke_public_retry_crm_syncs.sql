REVOKE EXECUTE ON FUNCTION public.retry_failed_crm_syncs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retry_failed_crm_syncs() TO service_role;