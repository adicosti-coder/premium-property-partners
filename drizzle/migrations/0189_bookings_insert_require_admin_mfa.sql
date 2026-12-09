DROP POLICY IF EXISTS "Admins can insert bookings" ON public.bookings;
CREATE POLICY "Admins can insert bookings" ON public.bookings FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_valid_admin_mfa()));
DROP POLICY IF EXISTS "Admins can update bookings" ON public.bookings;
CREATE POLICY "Admins can update bookings" ON public.bookings FOR UPDATE TO authenticated USING ((SELECT public.has_valid_admin_mfa())) WITH CHECK ((SELECT public.has_valid_admin_mfa()));