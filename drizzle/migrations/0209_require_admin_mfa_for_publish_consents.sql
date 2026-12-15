ALTER POLICY "Admins manage publish consents"
ON public.wa_publish_consents
TO authenticated
USING ((SELECT public.has_valid_admin_mfa()))
WITH CHECK ((SELECT public.has_valid_admin_mfa()));