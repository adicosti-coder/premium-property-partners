CREATE OR REPLACE FUNCTION public.is_internal_vitals_page(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT coalesce(p, '') ~ '^/(admin|auth|login)(/|$)'
$$;

CREATE OR REPLACE FUNCTION public.web_vitals_window_stats(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(metric text, device text, samples bigint, p75 double precision, good_rate double precision)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.metric, s.device, count(*)::bigint,
         percentile_cont(0.75) WITHIN GROUP (ORDER BY s.value),
         avg(CASE WHEN s.rating = 'good' THEN 1 ELSE 0 END)::double precision
  FROM public.web_vital_samples s
  WHERE s.created_at >= p_from AND s.created_at < p_to
    AND NOT public.is_internal_vitals_page(s.page_group)
  GROUP BY s.metric, s.device
$function$;
REVOKE EXECUTE ON FUNCTION public.web_vitals_window_stats(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;