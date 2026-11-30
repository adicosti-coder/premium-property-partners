CREATE OR REPLACE FUNCTION public.enqueue_email(queue_name text, payload jsonb)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pgmq
AS $function$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN pgmq.send(queue_name, payload);
EXCEPTION WHEN undefined_table THEN
  PERFORM pgmq.create(queue_name);
  RETURN pgmq.send(queue_name, payload);
END;
$function$;
REVOKE ALL ON FUNCTION public.enqueue_email(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_email(text, jsonb) TO service_role;
DO $tests$
BEGIN
  IF has_function_privilege('authenticated', 'public.enqueue_email(text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated users must not enqueue email';
  END IF;
  IF has_function_privilege('anon', 'public.enqueue_email(text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous users must not enqueue email';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.enqueue_email(text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Internal email producers must retain access';
  END IF;
  BEGIN
    PERFORM public.enqueue_email('auth_emails', '{}'::jsonb);
    RAISE EXCEPTION 'Missing service identity must fail closed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$tests$;