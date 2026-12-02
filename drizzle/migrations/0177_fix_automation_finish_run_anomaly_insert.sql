CREATE OR REPLACE FUNCTION public.automation_finish_run(_run_id uuid, _job_key text, _success boolean, _error text DEFAULT NULL::text, _payload jsonb DEFAULT '{}'::jsonb, _duration_ms integer DEFAULT NULL::integer, _status text DEFAULT NULL::text, _retry_count integer DEFAULT 0)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_auto_disable_threshold int := 5;
  v_new_failures int;
BEGIN
  v_status := COALESCE(_status, CASE WHEN _success THEN 'success' ELSE 'failed' END);
  IF _run_id IS NOT NULL THEN
    UPDATE public.automation_runs
    SET finished_at = now(), duration_ms = _duration_ms, status = v_status,
        error = CASE WHEN _success THEN NULL ELSE LEFT(COALESCE(_error,''),500) END,
        output_summary = COALESCE(_payload, '{}'::jsonb), retry_count = COALESCE(_retry_count, 0)
    WHERE id = _run_id;
  ELSE
    INSERT INTO public.automation_runs (job_key, started_at, finished_at, duration_ms, status, error, triggered_by, output_summary, retry_count)
    VALUES (_job_key, COALESCE(now() - make_interval(secs => COALESCE(_duration_ms, 0) / 1000.0), now()), now(), _duration_ms, v_status,
      CASE WHEN _success THEN NULL ELSE LEFT(COALESCE(_error,''),500) END, 'orchestrator', COALESCE(_payload, '{}'::jsonb), COALESCE(_retry_count, 0));
  END IF;

  UPDATE public.automation_jobs
  SET last_run_at = now(), last_status = v_status,
      last_error = CASE WHEN _success THEN NULL ELSE _error END,
      total_runs = total_runs + 1,
      total_successes = total_successes + CASE WHEN _success THEN 1 ELSE 0 END,
      consecutive_failures = CASE WHEN _success THEN 0 ELSE consecutive_failures + 1 END,
      enabled = CASE WHEN NOT _success AND consecutive_failures + 1 >= v_auto_disable_threshold THEN false ELSE enabled END,
      updated_at = now()
  WHERE job_key = _job_key
  RETURNING consecutive_failures INTO v_new_failures;

  IF NOT _success AND COALESCE(v_new_failures, 0) >= v_auto_disable_threshold THEN
    INSERT INTO public.automation_anomalies (metric, severity, context)
    VALUES ('job.auto_disabled:' || _job_key, 'critical',
      jsonb_build_object('job_key', _job_key, 'consecutive_failures', v_new_failures, 'last_error', LEFT(COALESCE(_error,''),500), 'auto_disabled', true));
  END IF;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.automation_finish_run(uuid,text,boolean,text,jsonb,integer,text,integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.automation_finish_run(uuid,text,boolean,text,jsonb,integer,text,integer) TO service_role;