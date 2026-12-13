CREATE TABLE public.lead_deletion_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  deleted_by uuid,
  actor text NOT NULL,
  lead_created_at timestamptz,
  source text,
  crm_status text,
  engagement_status text,
  campaign text,
  was_anonymized boolean NOT NULL DEFAULT false
);
CREATE INDEX lead_deletion_log_deleted_at_idx ON public.lead_deletion_log (deleted_at DESC);
CREATE INDEX lead_deletion_log_lead_id_idx ON public.lead_deletion_log (lead_id);
GRANT SELECT ON public.lead_deletion_log TO authenticated;
GRANT ALL ON public.lead_deletion_log TO service_role;
ALTER TABLE public.lead_deletion_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read lead deletion log" ON public.lead_deletion_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.lead_deletion_log IS 'One row per deleted lead, written by trigger. No personal data (no name, phone, email).';

CREATE OR REPLACE FUNCTION public.log_lead_deletion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  INSERT INTO public.lead_deletion_log
    (lead_id, deleted_by, actor, lead_created_at, source, crm_status, engagement_status, campaign, was_anonymized)
  VALUES (
    OLD.id, auth.uid(),
    CASE WHEN auth.uid() IS NOT NULL THEN 'admin' ELSE COALESCE(NULLIF(auth.role(), ''), 'system') END,
    OLD.created_at, left(OLD.source, 120), OLD.crm_status, OLD.engagement_status,
    left(COALESCE(OLD.simulation_data->'attribution'->>'utm_campaign', OLD.simulation_data->>'utm_campaign', OLD.simulation_data->>'campaign'), 120),
    OLD.anonymized_at IS NOT NULL
  );
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.log_lead_deletion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_log_lead_deletion AFTER DELETE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.log_lead_deletion();

CREATE OR REPLACE FUNCTION public.log_admin_leads_access()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF public.has_role(auth.uid(), 'admin') THEN
    INSERT INTO public.admin_access_logs (admin_user_id, table_name, action_type, record_id)
    VALUES (auth.uid(), 'leads', TG_OP, (CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END)::text);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$function$;