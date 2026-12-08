DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.admin_mark_prospect_agency(uuid)'::regprocedure);
  IF position('has_valid_admin_mfa' in d) = 0 THEN
    d := replace(d, 'IF NOT public.has_role(auth.uid(), ''admin'') THEN',
                    'IF NOT public.has_role(auth.uid(), ''admin'') OR NOT public.has_valid_admin_mfa() THEN');
    IF position('has_valid_admin_mfa' in d) = 0 THEN RAISE EXCEPTION 'patch failed'; END IF;
    EXECUTE d;
  END IF;
END $$;