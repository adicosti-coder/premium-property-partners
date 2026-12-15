-- Decizie Adrian (16 dec 2026): „Sub 85 nu bloca mesajele, doar blacklist la 85+".
-- Prima rulare Ember a blocat la mesaje anunțuri cu scor 50/70/80: triggerul
-- classify_seller_type marca `agentie` de la 50, iar prospect_is_agency (oglinda
-- SQL a isAgencyProspect) bloca de la 70, sub pragul de blacklist 85 și invizibil
-- în fluxul de aprobare. Acum pragul unic de blocare pe scor e 85 peste tot:
-- sub 85 anunțul clasificat nu e marcat agenție pentru fluxul de mesaje
-- (seller_type = privat, celelalte reguli rămân: lead_score > 60, telefon mobil,
-- interval, dezabonări); de la 85 în sus seller_type = agentie, mesajele se
-- blochează, iar blacklistul rămâne doar propunere spre aprobare, niciodată automat.
-- Marcajele manuale, lista de agenții, același număr în mai multe anunțuri și
-- confirmarea manuală ca privat își păstrează prioritatea, neschimbate.

CREATE OR REPLACE FUNCTION public.classify_seller_type()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_phone text := NULLIF(regexp_replace(COALESCE(NEW.phone_normalized, NEW.contact_phone, ''), '\D', '', 'g'), '');
  v_tail text;
  v_count int := 0;
  v_signal text;
BEGIN
  -- Anularea unui marcaj manual readuce exact starea salvată, fără reclasificare.
  IF current_setting('app.restore_triage_state', true) = 'on' THEN
    RETURN NEW;
  END IF;
  -- Confirmarea manuală ca privat are prioritate absolută (marcarea ca agenție o șterge întâi).
  IF NEW.private_confirmed_at IS NOT NULL THEN
    NEW.seller_type := 'privat';
    NEW.seller_type_reason := COALESCE(NULLIF(NEW.seller_type_reason, ''), 'Confirmat manual de administrator');
    RETURN NEW;
  END IF;
  IF v_phone IS NOT NULL THEN
    v_tail := right(v_phone, 9);
    IF EXISTS (SELECT 1 FROM agency_blocklist b WHERE b.phone_normalized IS NOT NULL AND right(regexp_replace(b.phone_normalized,'\D','','g'),9) = v_tail) THEN
      NEW.seller_type := 'agentie'; NEW.seller_type_reason := 'Număr în lista locală de agenții'; RETURN NEW;
    END IF;
  END IF;
  IF NEW.agency_marked_at IS NOT NULL THEN
    NEW.seller_type := 'agentie';
    NEW.seller_type_reason := CASE WHEN NEW.agency_mark_root IS NOT NULL
      THEN 'Același număr ca un anunț marcat manual ca agenție'
      ELSE 'Marcat manual ca agenție de administrator' END;
    RETURN NEW;
  END IF;
  IF v_phone IS NOT NULL THEN
    SELECT count(DISTINCT p.id) INTO v_count FROM prospect_listings p
     WHERE p.id <> NEW.id AND p.duplicate_of IS NULL AND p.id IS DISTINCT FROM NEW.duplicate_of
       AND right(regexp_replace(COALESCE(p.phone_normalized,p.contact_phone,''),'\D','','g'),9) = v_tail
       AND COALESCE(p.dedup_key,'') <> COALESCE(NEW.dedup_key,'#');
    IF v_count >= 2 THEN
      NEW.seller_type := 'agentie'; NEW.seller_type_reason := format('Același număr apare în %s alte anunțuri diferite', v_count); RETURN NEW;
    END IF;
  END IF;
  IF COALESCE(NEW.agency_suspicion_score, 0) >= 85 THEN
    NEW.seller_type := 'agentie'; NEW.seller_type_reason := COALESCE(NEW.agency_suspicion_reason, 'Scor suspiciune agenție ridicat'); RETURN NEW;
  END IF;
  v_signal := public.developer_agency_signal(NEW.title, NEW.description);
  IF v_signal IS NOT NULL THEN
    NEW.seller_type := 'de_verificat';
    NEW.seller_type_reason := format('Needs Review: text de dezvoltator/agenție („%s”) — aprobă manual înainte de apel', v_signal);
    RETURN NEW;
  END IF;
  IF v_phone IS NOT NULL AND NEW.agency_classified_at IS NOT NULL AND NEW.agency_suspicion_score IS NOT NULL AND NEW.agency_suspicion_score < 85 THEN
    NEW.seller_type := 'privat'; NEW.seller_type_reason := 'Scor de agenție sub pragul de blocare (85) — mesajele nu se blochează'; RETURN NEW;
  END IF;
  IF NEW.agency_classified_at IS NOT NULL AND NEW.agency_suspicion_score IS NULL THEN
    NEW.seller_type := 'de_verificat';
    NEW.seller_type_reason := COALESCE(NEW.agency_suspicion_reason, 'Clasificare automată neconcludentă — verificare manuală');
    RETURN NEW;
  END IF;
  NEW.seller_type := 'de_verificat'; NEW.seller_type_reason := 'Date insuficiente pentru confirmare';
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.prospect_is_agency(p public.prospect_listings)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT COALESCE(p.seller_type, '') IN ('agentie', 'agency')
      OR COALESCE(p.agency_suspicion_score, 0) >= 85
      OR COALESCE(p.owner_sentiment, '') = 'agentie'
      OR public.agency_text_norm(p.prospect_type) IN ('agentie', 'agency', 'agent', 'broker', 'agent imobiliar')
      OR public.agency_text_norm(concat_ws(' ', p.contact_name, array_to_string(p.tags, ' ')))
           ~ '\m(agenti\w*|agency|agent|agenta|broker\w*|imobiliare|srl|consultant\w* imobiliar\w*)\M'
      OR public.agency_text_norm(p.title)
           ~ '\m(agenti\w*|agency|agent|agenta|broker\w*|srl|consultant\w* imobiliar\w*)\M'
$$;

-- Reclasifică anunțurile deja blocate doar de scorul sub prag: actualizarea
-- agency_classified_at declanșează classify_seller_type și
-- mark_prospect_blocked_agency (care ridică blocked_agency când seller_type
-- devine privat). Rândurile marcate manual / în lista de agenții / cu același
-- număr în mai multe anunțuri rămân agenție prin regulile prioritare ale triggerului.
UPDATE public.prospect_listings
SET agency_classified_at = agency_classified_at
WHERE agency_classified_at IS NOT NULL
  AND agency_suspicion_score IS NOT NULL
  AND agency_suspicion_score < 85
  AND (seller_type = 'agentie' OR seller_type = 'de_verificat'
       OR outreach_status = 'blocked_agency');
