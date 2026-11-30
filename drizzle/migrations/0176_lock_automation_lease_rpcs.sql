REVOKE EXECUTE ON FUNCTION public.automation_acquire_run_lease(text,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.automation_acquire_run_lease(text,text,integer) TO service_role;
REVOKE EXECUTE ON FUNCTION public.automation_expire_stale_runs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.automation_expire_stale_runs(integer) TO service_role;