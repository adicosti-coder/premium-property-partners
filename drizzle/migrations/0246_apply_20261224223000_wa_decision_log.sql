-- Jurnalul de decizii WhatsApp per conversație (Adrian, 24 dec 2026).
--
-- După garda fluxului în doi pași (PR #181) și închiderea ieșirilor
-- (PR #182), o blocare corectă și o tăcere defectă arătau la fel în Admin:
-- nu se putea dovedi per conversație că au plecat împreună textul exact
-- aprobat, linkul de previzualizare și cele trei butoane, iar blocările nu
-- aveau jurnal. Tabelul de aici primește fiecare încercare prin poarta
-- comună (`wa-andrei-send`): ruta, clasificarea, decizia gărdei, motivul în
-- română, textul, linkul, butoanele trimise și id-ul Meta. Alertele merg în
-- `automation_anomalies`, vizibile în Admin → Astăzi.
CREATE TABLE IF NOT EXISTS public.wa_decision_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid REFERENCES public.wa_conversations(id) ON DELETE SET NULL,
  phone_normalized text,
  route text NOT NULL,
  classification text,
  decision text NOT NULL CHECK (decision IN ('allowed', 'blocked', 'sent', 'failed', 'alert')),
  reason_code text,
  reason_ro text NOT NULL,
  auto_kind text,
  template_name text,
  message_text text,
  preview_url text,
  buttons_sent jsonb NOT NULL DEFAULT '[]'::jsonb,
  wa_message_id text,
  window_expires_at timestamptz,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wa_decision_log_conversation_idx
  ON public.wa_decision_log (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wa_decision_log_created_idx
  ON public.wa_decision_log (created_at DESC);

ALTER TABLE public.wa_decision_log ENABLE ROW LEVEL SECURITY;

-- Citire doar pentru Admin autentificat; scrierea o fac funcțiile server
-- cu service role. Niciun acces anonim la jurnalul conversațiilor.
DROP POLICY IF EXISTS "wa_decision_log_admin_read" ON public.wa_decision_log;
CREATE POLICY "wa_decision_log_admin_read"
  ON public.wa_decision_log
  FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(), 'admin'));

REVOKE ALL ON TABLE public.wa_decision_log FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.wa_decision_log TO authenticated;
