DO $mig$
DECLARE
  v_def text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef('public.admin_web_vitals_summary()'::regprocedure) INTO v_def;
  IF position('has_valid_admin_mfa()' in v_def) > 0 THEN
    RETURN;
  END IF;
  v_new := replace(
    v_def,
    'IF NOT public.has_role(auth.uid(), ''admin''::app_role) THEN',
    'IF NOT public.has_valid_admin_mfa() THEN'
  );
  IF v_new = v_def THEN
    RAISE EXCEPTION 'admin_web_vitals_summary: role check not found, refusing to continue';
  END IF;
  EXECUTE v_new;
END
$mig$;

REVOKE ALL ON FUNCTION public.admin_web_vitals_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_web_vitals_summary() TO authenticated, service_role;