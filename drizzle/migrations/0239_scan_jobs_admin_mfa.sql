DROP POLICY IF EXISTS "Admins can view all scan jobs" ON public.prospect_scan_jobs;
CREATE POLICY "Admins can view all scan jobs" ON public.prospect_scan_jobs
  FOR SELECT TO authenticated
  USING (public.has_valid_admin_mfa());

DROP POLICY IF EXISTS "Admins can create scan jobs" ON public.prospect_scan_jobs;
CREATE POLICY "Admins can create scan jobs" ON public.prospect_scan_jobs
  FOR INSERT TO authenticated
  WITH CHECK (public.has_valid_admin_mfa() AND created_by = auth.uid());

DROP POLICY IF EXISTS "Admins can update scan jobs" ON public.prospect_scan_jobs;
CREATE POLICY "Admins can update scan jobs" ON public.prospect_scan_jobs
  FOR UPDATE TO authenticated
  USING (public.has_valid_admin_mfa())
  WITH CHECK (public.has_valid_admin_mfa());