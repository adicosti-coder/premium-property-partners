ALTER TABLE public.firecrawl_usage
  ADD COLUMN IF NOT EXISTS day date,
  ADD COLUMN IF NOT EXISTS day_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_limit integer NOT NULL DEFAULT 160;

CREATE OR REPLACE FUNCTION public.firecrawl_reserve_credits(_credits integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE m text := to_char(now() AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM');
        d date := (now() AT TIME ZONE 'Europe/Bucharest')::date; ok boolean;
BEGIN
  INSERT INTO public.firecrawl_usage(month) VALUES (m) ON CONFLICT (month) DO NOTHING;
  UPDATE public.firecrawl_usage SET day = d, day_used = 0 WHERE month = m AND day IS DISTINCT FROM d;
  UPDATE public.firecrawl_usage SET credits_used = credits_used + _credits, day_used = day_used + _credits, updated_at = now()
   WHERE month = m AND (paused_until IS NULL OR paused_until <= now())
     AND credits_used + _credits <= credit_limit AND day_used + _credits <= daily_limit
  RETURNING true INTO ok;
  RETURN COALESCE(ok, false);
END $function$;
REVOKE ALL ON FUNCTION public.firecrawl_reserve_credits(integer) FROM PUBLIC, anon, authenticated;

UPDATE public.firecrawl_usage SET day = (now() AT TIME ZONE 'Europe/Bucharest')::date, day_used = 0 WHERE month = '2026-12';