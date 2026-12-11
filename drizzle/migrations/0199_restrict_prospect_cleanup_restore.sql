REVOKE EXECUTE ON FUNCTION public.prospect_revert_cleanup_batch(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prospect_revert_cleanup_batch(text) TO service_role;

-- Regression assertions: no client role may run privileged batch restoration.
DO $test$
BEGIN
  IF has_function_privilege('anon', 'public.prospect_revert_cleanup_batch(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous callers must not restore cleanup batches';
  END IF;
  IF has_function_privilege('authenticated', 'public.prospect_revert_cleanup_batch(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Application accounts must not restore cleanup batches';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.prospect_revert_cleanup_batch(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Internal services must retain cleanup restoration access';
  END IF;
END
$test$;