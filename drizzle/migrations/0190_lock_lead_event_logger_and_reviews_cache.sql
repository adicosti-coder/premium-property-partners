REVOKE EXECUTE ON FUNCTION public.log_lead_event(uuid,text,text,text,int4,int4,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_lead_event(uuid,text,text,text,int4,int4,text,jsonb) TO service_role;

CREATE TABLE IF NOT EXISTS public.google_reviews_cache (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.google_reviews_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.google_reviews_cache FROM anon, authenticated;
GRANT ALL ON public.google_reviews_cache TO service_role;