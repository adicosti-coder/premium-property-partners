-- Story-urile programate nu erau preluate de niciun cron: jobul de feed
-- (social.make_scheduled_posts) exclude explicit media_type='STORY', iar modul
-- cron_story din process-scheduled-posts nu era invocat de niciun job.
-- Job separat, eșalonat la minimum 60 de minute, în fereastra 09-21.
INSERT INTO public.automation_jobs (job_key, category, label, description, enabled, schedule, trigger_type, config)
VALUES
  ('social.story_scheduled_posts', 'social', 'Social — Story-uri programate',
   'Trimite Story-urile programate din Social Engine, cel mult unul pe oră, între 09:00 și 21:00 (ora României).',
   true, '23 9-21 * * *', 'cron', '{"max_retries": 1, "timeout_ms": 120000}'::jsonb)
ON CONFLICT (job_key) DO NOTHING;
