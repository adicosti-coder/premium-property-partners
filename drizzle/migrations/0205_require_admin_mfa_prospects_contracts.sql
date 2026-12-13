ALTER POLICY "Admins can manage prospect listings" ON public.prospect_listings
  TO authenticated
  USING ((SELECT public.has_valid_admin_mfa()))
  WITH CHECK ((SELECT public.has_valid_admin_mfa()));

ALTER POLICY "Admins manage owner contracts" ON public.owner_contracts
  TO authenticated
  USING ((SELECT public.has_valid_admin_mfa()))
  WITH CHECK ((SELECT public.has_valid_admin_mfa()));

ALTER POLICY "Users can create listings" ON public.property_listings
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'pending_inspection'::listing_status);

ALTER POLICY "Users can update own pending listings" ON public.property_listings
  TO authenticated
  USING (auth.uid() = user_id AND status = 'pending_inspection'::listing_status)
  WITH CHECK (auth.uid() = user_id AND status = 'pending_inspection'::listing_status);

REVOKE EXECUTE ON FUNCTION public.purge_expired_idempotency_keys() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_idempotency_keys() TO service_role;