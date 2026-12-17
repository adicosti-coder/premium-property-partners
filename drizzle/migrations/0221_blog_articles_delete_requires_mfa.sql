DROP POLICY IF EXISTS "Admins can delete articles" ON public.blog_articles;
CREATE POLICY "Verified admins can delete articles"
  ON public.blog_articles
  FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) AND public.has_valid_admin_mfa());