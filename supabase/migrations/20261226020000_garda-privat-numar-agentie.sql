-- Gardă la clasificare: un rând `privat` nu mai poate coexista cu numărul
-- în `agency_blocklist`.
--
-- Defectul: triggerul `classify_seller_type` verifică lista de agenții
-- primul, deci un anunț nou/actualizat pe un număr blocat devine `agentie`.
-- Dar când numărul intră în listă DUPĂ ce anunțurile erau deja `privat`
-- (inclusiv confirmate manual), nimic nu le realinia: au rămas 10 astfel de
-- rânduri contradictorii, curățate manual, reversibil, cu audit, pe
-- 26 decembrie 2026. Fără gardă, contradicția reapărea la următoarea
-- intrare în listă.
--
-- Repararea, la rădăcină, în baza de date:
-- 1. La INSERT în `agency_blocklist` (sau UPDATE al telefonului), rândurile
--    `privat` de pe același număr (ultimele 9 cifre, ca peste tot) se
--    aliniază automat prin mecanismul existent de marcare agenție
--    (`_prospect_agency_mark_row`): starea veche se salvează în
--    `agency_mark_prev`, cozile neplecate se anulează, undo-ul din Admin
--    poate desface totul. Rândurile respinse (dismissed), pe care mecanismul
--    le sare, se aliniază cu aceeași salvare a stării vechi și rămân
--    respinse — nimic nu se reactivează.
-- 2. Fiecare aliniere scrie un rând în `admin_audit_log`
--    (`prospect.align_private_blocklisted_phone`), cu starea anterioară.
-- 3. Backfill o singură dată, la aplicarea migrării, pentru orice rând
--    `privat` rămas pe un număr blocat între curățare și deploy.
--
-- Nu se atinge nimic altceva: rândurile deja `agentie`/`de_verificat`,
-- numerele neblocate și confirmările pe numere neblocate rămân cum sunt.
-- Lista de agenții câștigă în fața confirmării „privat”, exact ca în
-- `classify_seller_type`, unde verificarea listei e prima.

CREATE OR REPLACE FUNCTION public._align_private_on_blocklisted_phone(
  p_tail text,
  p_actor uuid,
  p_root uuid,
  p_blocklist_id uuid,
  p_reason text
)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_row public.prospect_listings%ROWTYPE;
  r jsonb;
  v_aligned int := 0;
BEGIN
  IF p_tail IS NULL OR length(p_tail) < 9 THEN
    RETURN 0;
  END IF;

  FOR v_id IN
    SELECT s.id FROM public.prospect_listings s
     WHERE s.seller_type = 'privat'
       AND s.agency_marked_at IS NULL
       AND right(regexp_replace(COALESCE(s.phone_normalized, s.contact_phone, ''), '\D', '', 'g'), 9) = p_tail
     ORDER BY s.id
  LOOP
    SELECT * INTO v_row FROM public.prospect_listings WHERE id = v_id FOR UPDATE;
    -- Re-verificare sub lock: între selecție și lock rândul se putea schimba.
    IF NOT FOUND OR v_row.seller_type IS DISTINCT FROM 'privat' OR v_row.agency_marked_at IS NOT NULL THEN
      CONTINUE;
    END IF;

    r := public._prospect_agency_mark_row(v_id, p_actor, p_root);
    IF r IS NULL THEN
      -- Rând respins (dismissed): mecanismul de marcare îl sare deliberat.
      -- Îl aliniem cu aceeași salvare a stării vechi; rămâne respins.
      PERFORM set_config('app.skip_auto_outreach', 'on', true);
      UPDATE public.prospect_listings SET
        agency_marked_at = now(),
        agency_marked_by = p_actor,
        agency_mark_root = p_root,
        agency_mark_prev = jsonb_build_object(
          'seller_type', v_row.seller_type, 'seller_type_reason', v_row.seller_type_reason,
          'agency_classified_at', v_row.agency_classified_at,
          'outreach_status', v_row.outreach_status, 'outreach_status_at', v_row.outreach_status_at,
          'outreach_scheduled_at', v_row.outreach_scheduled_at, 'outreach_error', v_row.outreach_error,
          'private_confirmed_at', v_row.private_confirmed_at, 'private_confirmed_by', v_row.private_confirmed_by,
          'private_confirm_prev', v_row.private_confirm_prev, 'group_root', p_root,
          'wa_queue_ids', '[]'::jsonb, 'owner_outreach', '[]'::jsonb, 'ghost_ids', '[]'::jsonb),
        seller_type = 'agentie',
        seller_type_reason = 'Număr în lista locală de agenții',
        agency_classified_at = COALESCE(v_row.agency_classified_at, now()),
        private_confirmed_at = NULL, private_confirmed_by = NULL, private_confirm_prev = NULL,
        outreach_status = 'blocked_agency',
        outreach_status_at = now(),
        outreach_scheduled_at = NULL,
        outreach_error = 'agentie'
      WHERE id = v_id;
      PERFORM set_config('app.skip_auto_outreach', 'off', true);
      r := jsonb_build_object('wa', 0, 'owner_outreach', 0, 'calls', 0,
        'previous_seller_type', v_row.seller_type,
        'previous_outreach_status', v_row.outreach_status, 'dismissed', true);
    END IF;

    INSERT INTO public.admin_audit_log (actor_user_id, action, entity_type, entity_id, details)
    VALUES (p_actor, 'prospect.align_private_blocklisted_phone', 'prospect_listing', v_id::text,
            jsonb_build_object(
              'blocklist_id', p_blocklist_id, 'blocklist_reason', p_reason,
              'root_listing', p_root,
              'previous_seller_type', r->>'previous_seller_type',
              'previous_outreach_status', r->>'previous_outreach_status',
              'previous_private_confirmed_at', v_row.private_confirmed_at,
              'dismissed', COALESCE((r->>'dismissed')::boolean, false),
              'cancelled_wa', (r->>'wa')::int,
              'cancelled_owner_outreach', (r->>'owner_outreach')::int,
              'cancelled_calls', (r->>'calls')::int,
              'restore', 'Undo din Admin (agency_mark_prev) sau restaurare din acest audit'));

    v_aligned := v_aligned + 1;
  END LOOP;

  RETURN v_aligned;
END $function$;

REVOKE ALL ON FUNCTION public._align_private_on_blocklisted_phone(text, uuid, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.align_private_on_blocklist_entry()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_digits text := regexp_replace(COALESCE(NEW.phone_normalized, ''), '\D', '', 'g');
BEGIN
  -- Doar numere complete, ca la propagarea marcării manuale: un număr
  -- incomplet sau extras greșit nu aliniază nimic.
  IF v_digits ~ '^(40|0)(7[0-9]{8}|2[1-6][0-9]{7}|3[1-6][0-9]{7})$' THEN
    PERFORM public._align_private_on_blocklisted_phone(
      right(v_digits, 9), NEW.created_by, NEW.source_prospect_id, NEW.id, NEW.reason);
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.align_private_on_blocklist_entry()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_align_private_on_blocklist_entry ON public.agency_blocklist;
CREATE TRIGGER trg_align_private_on_blocklist_entry
  AFTER INSERT OR UPDATE OF phone_normalized ON public.agency_blocklist
  FOR EACH ROW
  EXECUTE FUNCTION public.align_private_on_blocklist_entry();

-- Backfill o singură dată: orice `privat` rămas pe un număr deja blocat
-- (între curățarea manuală din 26 decembrie 2026 și aplicarea migrării).
DO $$
DECLARE
  b record;
BEGIN
  FOR b IN
    SELECT DISTINCT ON (right(regexp_replace(phone_normalized, '\D', '', 'g'), 9))
      id, created_by, source_prospect_id, reason,
      right(regexp_replace(phone_normalized, '\D', '', 'g'), 9) AS tail
    FROM public.agency_blocklist
    WHERE phone_normalized IS NOT NULL
      AND regexp_replace(phone_normalized, '\D', '', 'g')
          ~ '^(40|0)(7[0-9]{8}|2[1-6][0-9]{7}|3[1-6][0-9]{7})$'
    ORDER BY right(regexp_replace(phone_normalized, '\D', '', 'g'), 9), created_at
  LOOP
    PERFORM public._align_private_on_blocklisted_phone(
      b.tail, b.created_by, b.source_prospect_id, b.id, b.reason);
  END LOOP;
END $$;
