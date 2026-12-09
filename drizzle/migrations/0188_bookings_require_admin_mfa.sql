ALTER POLICY "Admins can view all bookings" ON public.bookings USING ((select public.has_valid_admin_mfa()));
ALTER POLICY "Admins can update bookings" ON public.bookings USING ((select public.has_valid_admin_mfa()));
ALTER POLICY "Admins can delete bookings" ON public.bookings USING ((select public.has_valid_admin_mfa()));