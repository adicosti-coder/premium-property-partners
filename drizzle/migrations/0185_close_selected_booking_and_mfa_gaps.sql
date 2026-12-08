CREATE OR REPLACE FUNCTION public.enforce_appointment_phone_rate_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE recent_count int;
BEGIN
  IF auth.role() = 'service_role' THEN RETURN NEW; END IF;
  SELECT count(*) INTO recent_count FROM public.chatbot_appointments
   WHERE contact_phone = NEW.contact_phone AND created_at > now() - interval '10 minutes';
  IF recent_count >= 5 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_appointment_phone_rate_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_appointment_phone_rate_limit ON public.chatbot_appointments;
CREATE TRIGGER trg_enforce_appointment_phone_rate_limit BEFORE INSERT ON public.chatbot_appointments
FOR EACH ROW EXECUTE FUNCTION public.enforce_appointment_phone_rate_limit();

ALTER POLICY "Public can create valid appointments" ON public.chatbot_appointments
WITH CHECK (((length(contact_name) >= 2) AND (length(contact_name) <= 120)) AND ((length(contact_phone) >= 7) AND (length(contact_phone) <= 40)) AND (appointment_type IS NOT NULL) AND ((length(appointment_type) >= 2) AND (length(appointment_type) <= 80)) AND ((contact_email IS NULL) OR (contact_email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'::text)) AND ((user_id IS NULL) OR (user_id = auth.uid())));

REVOKE EXECUTE ON FUNCTION public.check_appointment_phone_rate_limit(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_appointment_phone_rate_limit(text) TO service_role;

DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.admin_agency_classify_status()'::regprocedure);
  d := replace(d, 'OR public.has_role(auth.uid(), ''admin''))', 'OR (public.has_role(auth.uid(), ''admin'') AND public.has_valid_admin_mfa()))');
  IF position('has_valid_admin_mfa' in d) = 0 THEN RAISE EXCEPTION 'patch failed'; END IF;
  EXECUTE d;
END $$;