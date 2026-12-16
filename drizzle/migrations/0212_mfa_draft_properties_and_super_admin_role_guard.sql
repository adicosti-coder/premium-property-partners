DROP POLICY IF EXISTS "Active properties are publicly readable" ON public.properties;
CREATE POLICY "Active properties are publicly readable" ON public.properties
  FOR SELECT TO public
  USING (((is_active = true) AND (needs_review IS NOT TRUE)) OR (SELECT public.has_valid_admin_mfa()));

DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
CREATE POLICY "Admins can manage roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (
    ((role <> 'super_admin'::public.app_role) AND (SELECT public.has_valid_admin_mfa()))
    OR (SELECT public.has_role(auth.uid(), 'super_admin'::public.app_role))
  )
  WITH CHECK (
    ((role <> 'super_admin'::public.app_role) AND (SELECT public.has_valid_admin_mfa()))
    OR (SELECT public.has_role(auth.uid(), 'super_admin'::public.app_role))
  );