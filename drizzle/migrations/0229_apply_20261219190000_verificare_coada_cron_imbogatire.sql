-- lovable-cron-fallback-reviewed: Pastrez reconcilierea cozii la 5 minute, ceruta de migratia existenta; 288 rulari/zi, cu maximum 5 minute intarziere si cost recurent pentru verificarile fara lucru.
-- Repară autentificarea cronului de îmbogățire (diagnostic 19 dec 2026):
-- jobul trimitea x-webhook-secret din vault, care nu mai corespunde cheii
-- service-role din mediul funcțiilor, iar workerul răspundea 401
-- „Auth required” — backlog-ul rămânea „pending” cu 0 încercări.
-- Forma aliniată cu celelalte cronuri: x-cron-secret din
-- get_cron_reconcile_secret(), acceptat de requireInternalOrAdmin.
-- Idempotent: rescriem același job, cu același program și corp.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'enrichment-backlog-worker-5m') THEN
    PERFORM cron.unschedule('enrichment-backlog-worker-5m');
  END IF;
END $$;

SELECT cron.schedule(
  'enrichment-backlog-worker-5m',
  '*/5 * * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://mvzssjyzbwccioqvhjpo.supabase.co/functions/v1/enrichment-backlog-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', public.get_cron_reconcile_secret()
    ),
    body := jsonb_build_object('batch_size', 5, 'triggered_by', 'cron')
  );
  $cron$
);