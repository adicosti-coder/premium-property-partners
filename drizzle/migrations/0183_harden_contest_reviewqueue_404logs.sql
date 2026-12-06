CREATE OR REPLACE FUNCTION public.guard_article_submission_status()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::app_role) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
    NEW.vote_count := 0;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.status := OLD.status;
    END IF;
    -- vote_count may only change through the vote trigger (nested trigger call)
    IF NEW.vote_count IS DISTINCT FROM OLD.vote_count AND pg_trigger_depth() <= 1 THEN
      NEW.vote_count := OLD.vote_count;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.guard_contest_winner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE top_id uuid;
BEGIN
  IF NEW.winner_submission_id IS NULL
     OR NEW.winner_submission_id IS NOT DISTINCT FROM (CASE WHEN TG_OP='UPDATE' THEN OLD.winner_submission_id END) THEN
    RETURN NEW;
  END IF;
  SELECT s.id INTO top_id FROM public.user_article_submissions s
  WHERE s.contest_period_id = NEW.id AND s.status IN ('approved','winner')
  ORDER BY s.vote_count DESC, s.created_at ASC LIMIT 1;
  IF top_id IS NULL OR top_id <> NEW.winner_submission_id THEN
    RAISE EXCEPTION 'Winner must be the top-voted approved submission of this contest';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_contest_winner() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_contest_winner ON public.contest_periods;
CREATE TRIGGER trg_guard_contest_winner BEFORE INSERT OR UPDATE OF winner_submission_id ON public.contest_periods
FOR EACH ROW EXECUTE FUNCTION public.guard_contest_winner();

DROP POLICY IF EXISTS "Active properties are publicly readable" ON public.properties;
CREATE POLICY "Active properties are publicly readable" ON public.properties FOR SELECT
USING (((is_active = true) AND (needs_review IS NOT TRUE)) OR public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Admins can read 404 logs" ON public.admin_404_logs;
CREATE POLICY "Admins can read 404 logs" ON public.admin_404_logs FOR SELECT TO authenticated
USING (public.has_valid_admin_mfa());