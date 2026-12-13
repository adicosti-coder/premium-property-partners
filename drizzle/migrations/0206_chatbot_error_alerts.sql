CREATE TABLE public.chatbot_error_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  error_type text NOT NULL,
  http_status integer,
  model text,
  function_name text NOT NULL,
  stage text
);
CREATE INDEX chatbot_error_events_occurred_at_idx ON public.chatbot_error_events (occurred_at DESC);
GRANT SELECT ON public.chatbot_error_events TO authenticated;
GRANT ALL ON public.chatbot_error_events TO service_role;
ALTER TABLE public.chatbot_error_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read chatbot error events" ON public.chatbot_error_events
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.chatbot_error_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type text NOT NULL,
  hour_key text NOT NULL UNIQUE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL,
  error_count integer NOT NULL DEFAULT 1,
  email_sent boolean NOT NULL DEFAULT false,
  email_error text
);
CREATE INDEX chatbot_error_alerts_type_sent_idx ON public.chatbot_error_alerts (alert_type, sent_at DESC);
GRANT SELECT ON public.chatbot_error_alerts TO authenticated;
GRANT ALL ON public.chatbot_error_alerts TO service_role;
ALTER TABLE public.chatbot_error_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read chatbot error alerts" ON public.chatbot_error_alerts
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));