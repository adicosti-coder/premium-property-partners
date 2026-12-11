CREATE OR REPLACE FUNCTION public.leads_strip_client_email_tracking()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
    NEW.email_message_id := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_leads_strip_client_email_tracking ON public.leads;
CREATE TRIGGER trg_leads_strip_client_email_tracking BEFORE INSERT OR UPDATE OF email_message_id ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.leads_strip_client_email_tracking();

CREATE OR REPLACE FUNCTION public.wa_consent_unpublish_on_revoke()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    UPDATE public.owner_public_listings
       SET is_published = false, unpublished_at = now()
     WHERE is_published AND (consent_id = NEW.id
        OR (NEW.prospect_listing_id IS NOT NULL AND prospect_listing_id = NEW.prospect_listing_id));
    IF NEW.property_id IS NOT NULL THEN
      UPDATE public.properties SET is_active = false WHERE id = NEW.property_id;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.wa_consent_unpublish_on_revoke() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wa_consent_unpublish_on_revoke ON public.wa_publish_consents;
CREATE TRIGGER trg_wa_consent_unpublish_on_revoke AFTER UPDATE OF revoked_at ON public.wa_publish_consents
FOR EACH ROW EXECUTE FUNCTION public.wa_consent_unpublish_on_revoke();

CREATE OR REPLACE FUNCTION public.guard_article_submission_status()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF public.has_role(auth.uid(), 'admin'::app_role) THEN
    IF TG_OP = 'INSERT' THEN
      NEW.vote_count := 0;
      IF NEW.user_id = auth.uid() THEN NEW.status := 'pending'; END IF;
    ELSE
      IF NEW.vote_count IS DISTINCT FROM OLD.vote_count AND pg_trigger_depth() <= 1 THEN
        NEW.vote_count := OLD.vote_count;
      END IF;
      IF NEW.user_id = auth.uid() AND NEW.status IS DISTINCT FROM OLD.status THEN
        NEW.status := OLD.status;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
    NEW.vote_count := 0;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.status := OLD.status;
    END IF;
    IF NEW.vote_count IS DISTINCT FROM OLD.vote_count AND pg_trigger_depth() <= 1 THEN
      NEW.vote_count := OLD.vote_count;
    END IF;
  END IF;
  RETURN NEW;
END $function$;