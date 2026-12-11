CREATE OR REPLACE FUNCTION public.firecrawl_adjust_credits(_delta integer, _exhausted boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE m text := to_char(now() AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM'); nxt timestamptz := public.firecrawl_next_bucharest_midnight();
BEGIN
  INSERT INTO public.firecrawl_usage(month) VALUES (m) ON CONFLICT (month) DO NOTHING;
  UPDATE public.firecrawl_usage SET credits_used = GREATEST(0, credits_used + _delta),
    day_used = GREATEST(0, day_used + _delta),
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
REVOKE ALL ON FUNCTION public.firecrawl_adjust_credits(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.firecrawl_adjust_credits(integer, boolean), public.firecrawl_reserve_credits(integer), public.firecrawl_record_balance(integer, integer, timestamptz, text) TO service_role;