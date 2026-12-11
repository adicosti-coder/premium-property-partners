ALTER TABLE public.firecrawl_usage
  ADD COLUMN IF NOT EXISTS paused_until timestamptz,
  ADD COLUMN IF NOT EXISTS real_remaining integer,
  ADD COLUMN IF NOT EXISTS real_plan_credits integer,
  ADD COLUMN IF NOT EXISTS real_period_end timestamptz,
  ADD COLUMN IF NOT EXISTS real_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS balance_source text;
ALTER TABLE public.firecrawl_usage ALTER COLUMN credit_limit SET DEFAULT 5000;
COMMENT ON COLUMN public.firecrawl_usage.exhausted_at IS 'Historical: last time Firecrawl answered 402. Blocking now uses paused_until.';
UPDATE public.firecrawl_usage SET credit_limit = 5000, paused_until = NULL WHERE month >= '2026-12';

CREATE OR REPLACE FUNCTION public.firecrawl_next_bucharest_midnight()
RETURNS timestamptz LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT ((date_trunc('day', now() AT TIME ZONE 'Europe/Bucharest') + interval '1 day') AT TIME ZONE 'Europe/Bucharest')
$$;

CREATE OR REPLACE FUNCTION public.firecrawl_reserve_credits(_credits integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE m text := to_char(now() AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM'); ok boolean;
BEGIN
  INSERT INTO public.firecrawl_usage(month) VALUES (m) ON CONFLICT (month) DO NOTHING;
  UPDATE public.firecrawl_usage SET credits_used = credits_used + _credits, updated_at = now()
   WHERE month = m AND (paused_until IS NULL OR paused_until <= now()) AND credits_used + _credits <= credit_limit
  RETURNING true INTO ok;
  RETURN COALESCE(ok, false);
END $function$;

CREATE OR REPLACE FUNCTION public.firecrawl_adjust_credits(_delta integer, _exhausted boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE m text := to_char(now() AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM'); nxt timestamptz := public.firecrawl_next_bucharest_midnight();
BEGIN
  INSERT INTO public.firecrawl_usage(month) VALUES (m) ON CONFLICT (month) DO NOTHING;
  UPDATE public.firecrawl_usage SET credits_used = GREATEST(0, credits_used + _delta),
    exhausted_at = CASE WHEN _exhausted THEN now() ELSE exhausted_at END,
    paused_until = CASE WHEN _exhausted THEN nxt ELSE paused_until END, updated_at = now()
   WHERE month = m;
  IF _exhausted THEN
    UPDATE public.scraper_health_incidents SET occurrences = occurrences + 1, last_seen_at = now(),
      detail = detail || jsonb_build_object('paused_until', nxt),
      remediation = 'Firecrawl a răspuns 402 (fără credite). Apelurile sunt pe pauză până la ' || to_char(nxt AT TIME ZONE 'Europe/Bucharest','DD.MM HH24:MI') || ' sau până la o verificare reușită a soldului.'
     WHERE kind = 'firecrawl_paused_402' AND status = 'open';
    IF NOT FOUND THEN
      INSERT INTO public.scraper_health_incidents(kind, target, severity, detail, remediation)
      VALUES ('firecrawl_paused_402', 'firecrawl', 'warning', jsonb_build_object('paused_until', nxt),
        'Firecrawl a răspuns 402 (fără credite). Apelurile sunt pe pauză până la ' || to_char(nxt AT TIME ZONE 'Europe/Bucharest','DD.MM HH24:MI') || ' sau până la o verificare reușită a soldului.');
    END IF;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.firecrawl_record_balance(_remaining integer, _plan integer, _period_end timestamptz, _source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE m text := to_char(now() AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM'); thr int := 500; plan int := COALESCE(NULLIF(_plan,0), 5000);
BEGIN
  INSERT INTO public.firecrawl_usage(month) VALUES (m) ON CONFLICT (month) DO NOTHING;
  UPDATE public.firecrawl_usage SET real_remaining = _remaining, real_plan_credits = plan, real_period_end = _period_end,
    real_checked_at = now(), balance_source = _source, credit_limit = plan,
    credits_used = GREATEST(0, plan - _remaining),
    paused_until = CASE WHEN _remaining > 0 THEN NULL ELSE COALESCE(paused_until, public.firecrawl_next_bucharest_midnight()) END,
    updated_at = now()
   WHERE month = m;
  IF _remaining > 0 THEN
    UPDATE public.scraper_health_incidents SET status = 'resolved', resolved_at = now()
     WHERE kind = 'firecrawl_paused_402' AND status = 'open';
  END IF;
  IF _remaining < thr THEN
    UPDATE public.scraper_health_incidents SET occurrences = occurrences + 1, last_seen_at = now(),
      detail = jsonb_build_object('remaining', _remaining, 'plan', plan, 'source', _source, 'period_end', _period_end)
     WHERE kind = 'firecrawl_low_credits' AND status = 'open';
    IF NOT FOUND THEN
      INSERT INTO public.scraper_health_incidents(kind, target, severity, detail, remediation)
      VALUES ('firecrawl_low_credits', 'firecrawl', 'warning',
        jsonb_build_object('remaining', _remaining, 'plan', plan, 'source', _source, 'period_end', _period_end),
        'Sub 500 de credite Firecrawl rămase. Reîncarcă sau așteaptă resetarea planului.');
    END IF;
  ELSE
    UPDATE public.scraper_health_incidents SET status = 'resolved', resolved_at = now()
     WHERE kind = 'firecrawl_low_credits' AND status = 'open';
  END IF;
  RETURN jsonb_build_object('remaining', _remaining, 'plan', plan, 'low', _remaining < thr);
END $function$;
REVOKE ALL ON FUNCTION public.firecrawl_record_balance(integer, integer, timestamptz, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.firecrawl_reserve_credits(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.firecrawl_adjust_credits(integer, boolean) FROM PUBLIC, anon, authenticated;

INSERT INTO public.prospect_ingest_sources(source_platform, ingest_enabled, reason)
VALUES ('OLX', false, 'În așteptarea reparării tokenului Apify (11 dec 2026) — nu este reparat')
ON CONFLICT (source_platform) DO UPDATE SET ingest_enabled = false, reason = EXCLUDED.reason, updated_at = now();