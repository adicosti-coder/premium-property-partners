DROP POLICY "Admins can read lead deletion log" ON public.lead_deletion_log;
CREATE POLICY "Admins can read lead deletion log" ON public.lead_deletion_log
  FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));