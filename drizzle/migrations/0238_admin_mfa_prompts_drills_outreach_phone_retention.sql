-- 1. Propuneri de prompt: citire doar cu verificare suplimentară
DROP POLICY IF EXISTS "admins read prompt proposals" ON public.agent_prompts_history;
CREATE POLICY "admins read prompt proposals" ON public.agent_prompts_history
  FOR SELECT TO authenticated USING (public.has_valid_admin_mfa());

-- 2. Rezultate teste de apel: citire doar cu verificare suplimentară
DROP POLICY IF EXISTS "admins read drill runs" ON public.voice_agent_drill_runs;
CREATE POLICY "admins read drill runs" ON public.voice_agent_drill_runs
  FOR SELECT TO authenticated USING (public.has_valid_admin_mfa());

-- 3. Mesaje către proprietari: acces doar cu verificare suplimentară
DROP POLICY IF EXISTS "Admins manage owner outreach messages" ON public.owner_outreach_messages;
CREATE POLICY "Admins manage owner outreach messages" ON public.owner_outreach_messages
  FOR ALL TO authenticated
  USING (public.has_valid_admin_mfa())
  WITH CHECK (public.has_valid_admin_mfa());

-- 4. Curățarea cererilor vechi
CREATE OR REPLACE FUNCTION public.admin_run_lead_retention()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_valid_admin_mfa() THEN
    RAISE EXCEPTION 'Admin required';
  END IF;
  RETURN public.anonymize_expired_leads();
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.admin_run_lead_retention() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_run_lead_retention() TO authenticated, service_role;

-- 5. Corectarea telefonului: aceeași funcție, doar verificarea de acces schimbată
DO $do$
DECLARE
  d text;
  n text;
BEGIN
  d := pg_get_functiondef('public.admin_update_prospect_phone(uuid,text)'::regprocedure);
  IF position('has_valid_admin_mfa' in d) = 0 THEN
    n := replace(d, $q$IF NOT public.has_role(auth.uid(), 'admin') THEN$q$, $q$IF NOT public.has_valid_admin_mfa() THEN$q$);
    IF n = d THEN
      RAISE EXCEPTION 'admin_update_prospect_phone: verificarea de rol nu a fost găsită';
    END IF;
    EXECUTE n;
  END IF;
END
$do$;
REVOKE EXECUTE ON FUNCTION public.admin_update_prospect_phone(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_prospect_phone(uuid, text) TO authenticated, service_role;