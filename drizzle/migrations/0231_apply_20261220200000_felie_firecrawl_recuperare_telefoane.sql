-- Felie din plafonul zilnic Firecrawl rezervată recuperării telefoanelor
-- (Adrian, 20 dec 2026): colectarea consuma plafonul zilnic intern comun
-- (160 credite) înaintea loturilor de recuperare, care eșuau seara întreagă
-- (lotul de la 16:15: 8 încercați, 0 recuperați), deși soldul lunar era
-- 3.580/5.000. 60 de credite din plafonul zilnic sunt rezervate recuperării
-- telefoanelor (cel puțin 12 apeluri stealth estimate la 5 credite):
-- apelurile cu _purpose='phone_recovery' pot folosi tot plafonul zilnic,
-- celelalte (colectare, SEO) sunt plafonate la daily_limit - 60 până la
-- ora 21:00 Europe/Bucharest (după ultimul lot de recuperare, 20:15), când
-- felia nefolosită se eliberează pentru colectarea de la 22:00.
-- Politica pură: _shared/firecrawlBalance.ts
-- (FIRECRAWL_PHONE_RECOVERY_DAILY_RESERVE / _RELEASE_HOUR), gardă în
-- src/lib/firecrawlBudgetGuard.test.ts. Pragurile >60/85 neschimbate.
-- _purpose are valoare implicită 'other', deci apelanții nedeployați încă
-- (care trimit doar _credits) continuă să funcționeze.

DROP FUNCTION IF EXISTS public.firecrawl_reserve_credits(integer);

CREATE OR REPLACE FUNCTION public.firecrawl_reserve_credits(_credits integer, _purpose text DEFAULT 'other')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE m text := to_char(now() AT TIME ZONE 'Europe/Bucharest', 'YYYY-MM');
        d date := (now() AT TIME ZONE 'Europe/Bucharest')::date;
        h integer := extract(hour FROM now() AT TIME ZONE 'Europe/Bucharest')::integer;
        ok boolean;
BEGIN
  INSERT INTO public.firecrawl_usage(month) VALUES (m) ON CONFLICT (month) DO NOTHING;
  UPDATE public.firecrawl_usage SET day = d, day_used = 0 WHERE month = m AND day IS DISTINCT FROM d;
  UPDATE public.firecrawl_usage SET credits_used = credits_used + _credits, day_used = day_used + _credits, updated_at = now()
   WHERE month = m AND (paused_until IS NULL OR paused_until <= now())
     AND credits_used + _credits <= credit_limit
     AND day_used + _credits <= CASE
           WHEN _purpose = 'phone_recovery' OR h >= 21 THEN daily_limit
           ELSE GREATEST(0, daily_limit - 60)
         END
  RETURNING true INTO ok;
  RETURN COALESCE(ok, false);
END $function$;

REVOKE ALL ON FUNCTION public.firecrawl_reserve_credits(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.firecrawl_reserve_credits(integer, text) TO service_role;
