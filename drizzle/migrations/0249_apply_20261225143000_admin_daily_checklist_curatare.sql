-- Curățarea automată a liniilor vechi din checklistul zilnic Admin.
-- Tabela admin_daily_checklist ține o singură linie per zi; păstrăm
-- ultimele 90 de zile (istoric suficient pentru verificare) și ștergem
-- restul zilnic, ca tabela să nu crească nelimitat.
-- Ștergerea rulează din pg_cron ca postgres, deci nu e nevoie de politică
-- DELETE pentru admin și nu se deschide nimic spre anon/authenticated.
-- Idempotent: rescriem același job, cu același program și corp.

-- Curățare o dată, la aplicarea migrării, înainte de primul cron.
DELETE FROM public.admin_daily_checklist
WHERE day < (now() AT TIME ZONE 'Europe/Bucharest')::date - interval '90 days';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'admin-daily-checklist-cleanup') THEN
    PERFORM cron.unschedule('admin-daily-checklist-cleanup');
  END IF;
END $$;

SELECT cron.schedule(
  'admin-daily-checklist-cleanup',
  '15 3 * * *',
  $cron$
  DELETE FROM public.admin_daily_checklist
  WHERE day < (now() AT TIME ZONE 'Europe/Bucharest')::date - interval '90 days';
  $cron$
);
