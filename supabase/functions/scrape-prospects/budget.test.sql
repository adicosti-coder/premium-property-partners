-- Transactional regression: no synthetic balances, incidents or quota consumption persist.
BEGIN;
DO $$
DECLARE m text := to_char(now() AT TIME ZONE 'Europe/Bucharest','YYYY-MM');
        nxt timestamptz; actual timestamptz; v int; n int;
BEGIN
  UPDATE public.firecrawl_usage SET credits_used=2, credit_limit=5000, day=(now() AT TIME ZONE 'Europe/Bucharest')::date,
    day_used=0, daily_limit=160, paused_until=null WHERE month=m;
  ASSERT public.firecrawl_reserve_credits(5), 'First request must reserve';
  PERFORM public.firecrawl_adjust_credits(-4, false);
  SELECT day_used INTO v FROM public.firecrawl_usage WHERE month=m;
  ASSERT v=1, 'Daily usage must reconcile to actual 1 credit';
  PERFORM public.firecrawl_adjust_credits(0, true);
  SELECT paused_until INTO actual FROM public.firecrawl_usage WHERE month=m;
  nxt := ((date_trunc('day', now() AT TIME ZONE 'Europe/Bucharest')+interval '1 day') AT TIME ZONE 'Europe/Bucharest');
  ASSERT actual=nxt, '402 must pause until next Bucharest midnight';
  ASSERT NOT public.firecrawl_reserve_credits(1), '402 must block the next request';
  SELECT count(*) INTO n FROM public.scraper_health_incidents WHERE kind='firecrawl_paused_402' AND status='open';
  ASSERT n>=1, '402 must record an incident';
  UPDATE public.firecrawl_usage SET paused_until=now()-interval '1 second' WHERE month=m;
  ASSERT public.firecrawl_reserve_credits(1), 'Past pause must automatically release';
  PERFORM public.firecrawl_adjust_credits(0, true);
  PERFORM public.firecrawl_record_balance(4998,5000,null,'transactional-test-not-live');
  ASSERT public.firecrawl_reserve_credits(1), 'Verified positive balance must release pause';
  PERFORM public.firecrawl_record_balance(499,5000,null,'transactional-test-not-live');
  SELECT count(*) INTO n FROM public.scraper_health_incidents WHERE kind='firecrawl_low_credits' AND status='open';
  ASSERT n>=1, 'Below 500 must raise low-credit incident';
  PERFORM public.firecrawl_record_balance(500,5000,null,'transactional-test-not-live');
  SELECT count(*) INTO n FROM public.scraper_health_incidents WHERE kind='firecrawl_low_credits' AND status='open';
  ASSERT n=0, '500 is not below threshold';
  UPDATE public.firecrawl_usage SET day_used=160 WHERE month=m;
  ASSERT NOT public.firecrawl_reserve_credits(1), 'Daily cap must block';
  UPDATE public.firecrawl_usage SET day=(now() AT TIME ZONE 'Europe/Bucharest')::date-1, paused_until=null WHERE month=m;
  ASSERT public.firecrawl_reserve_credits(1), 'Daily cap must automatically reset next day';
END $$;
ROLLBACK;
