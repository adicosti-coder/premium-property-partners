-- Reparație „Emailuri nelivrate (42)” (27 decembrie 2026).
--
-- Cauza rafalei 429: în live există triggerul trg_prospect_new_listing_alert
-- (AFTER INSERT, FOR EACH ROW, pe prospect_listings), care pornește alerta
-- agregată prospect-new-listings-alert la FIECARE anunț nou. Triggerul și
-- funcția lui nu există în repo (drift live față de main) și contrazic regula
-- stabilită: anunțurile noi nu trimit email per anunț; rezumatul per
-- fereastră îl trimite moderation-digest, iar alerta agregată rămâne pe
-- cronul orar prospect-new-listings-alert-hourly.
-- Dovadă: 24 decembrie, 31 de rulări paralele ale aceleiași alerte
-- „32 anunțuri noi găsite”, 11 emailuri respinse 429 (limita Resend 10/s),
-- restul duplicate; 27 decembrie, încă 5 rulări paralele.
--
-- Migrarea scoate triggerul și funcția lui din live (aduse astfel în repo ca
-- istoric) și confirmă rândurile deja retrimise cu succes rămase
-- neconfirmate. Nimic șters din admin_email_failures, nimic retrimis.
-- Reversibil: triggerul se poate recrea manual dacă Adrian decide altfel;
-- confirmarea rândurilor se poate anula din acknowledged_at = resent_at.

DROP TRIGGER IF EXISTS trg_prospect_new_listing_alert ON public.prospect_listings;

-- Funcția triggerului, indiferent de semnătura cu care a fost creată în live.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'notify_new_prospect_listing_immediate'
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s', r.sig);
  END LOOP;
END $$;

-- Rândurile retrimise automat cu succes (resent_at completat) dar rămase
-- neconfirmate nu sunt „nelivrate”: emailul a ajuns. Confirmarea le scoate
-- din panouri; cele 42 cunoscute au fost curățate auditat pe 27 decembrie,
-- backfill-ul acoperă orice rând apărut între curățare și aplicarea migrării.
UPDATE public.admin_email_failures
SET acknowledged_at = resent_at
WHERE acknowledged_at IS NULL
  AND resent_at IS NOT NULL;
