ALTER POLICY "Admins manage social posts" ON public.social_posts
  USING ((select public.has_valid_admin_mfa()))
  WITH CHECK ((select public.has_valid_admin_mfa()));

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'social_posts' AND permissive = 'PERMISSIVE'
      AND (roles <> ARRAY['authenticated']::name[]
        OR position('has_valid_admin_mfa()' in coalesce(qual, '')) = 0
        OR (cmd IN ('ALL','INSERT','UPDATE') AND position('has_valid_admin_mfa()' in coalesce(with_check, '')) = 0))
  ) THEN
    RAISE EXCEPTION 'social_posts policy must require verified admin MFA';
  END IF;
END $$;