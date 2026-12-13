CREATE TABLE public.prospect_collection_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  triggered_by text NOT NULL DEFAULT 'unknown',
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  source_platform text NOT NULL,
  new_listings integer NOT NULL DEFAULT 0,
  updated_listings integer NOT NULL DEFAULT 0,
  rejected_listings integer NOT NULL DEFAULT 0,
  rejected_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  saved_quality jsonb NOT NULL DEFAULT '{}'::jsonb,
  searches integer NOT NULL DEFAULT 0,
  cards_found integer NOT NULL DEFAULT 0,
  failures integer NOT NULL DEFAULT 0,
  last_error text,
  provider_stats jsonb,
  UNIQUE (run_id, source_platform)
);
CREATE INDEX prospect_collection_reports_started_idx ON public.prospect_collection_reports (started_at DESC, source_platform);
ALTER TABLE public.prospect_collection_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prospect_collection_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.prospect_collection_reports TO authenticated;
GRANT ALL ON public.prospect_collection_reports TO service_role;
CREATE POLICY "Admins read collection reports" ON public.prospect_collection_reports
  FOR SELECT TO authenticated
  USING (public.has_role((select auth.uid()), 'admin'::public.app_role));