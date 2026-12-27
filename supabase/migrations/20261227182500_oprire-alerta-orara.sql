-- Decizia lui Adrian, 2026-12-27 18:20 EET: „Oprim alerta orară, rămâne digestul".
-- Alerta orară de anunțuri noi (prospect-new-listings-alert) se oprește;
-- moderation-digest (lead.moderation_digest, 08:00/11:00/14:00/17:00/20:00)
-- și rapoartele de dimineață rămân neschimbate.
--
-- Jobul pg_cron a fost deja dezactivat direct în live, reversibil și auditat
-- (admin_audit_log: cron_job_deactivated_hourly_listings_alert, cu starea veche
-- și instrucțiunea de restaurare). Migrarea aceasta face oprirea permanentă în
-- cod: la orice reaplicare/reconstrucție, jobul rămâne inactiv și nu se
-- reactivează din migrarea veche drizzle 0030. Nimic nu se șterge: jobul,
-- funcția și istoricul rămân; reactivarea e o singură comandă, la decizia lui
-- Adrian: SELECT cron.alter_job(jobid, active := true) FROM cron.job
-- WHERE jobname = 'prospect-new-listings-alert-hourly';

DO $$
DECLARE
  j record;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RETURN;
  END IF;
  SELECT jobid, active INTO j
  FROM cron.job
  WHERE jobname = 'prospect-new-listings-alert-hourly';
  IF FOUND AND j.active THEN
    PERFORM cron.alter_job(j.jobid, active := false);
  END IF;
END $$;
