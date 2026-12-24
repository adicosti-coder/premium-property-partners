-- Contorul comun de prim contact: luni–sâmbătă (Adrian, 24 dec 2026).
--
-- Regula aprobată a fost mereu luni–sâmbătă, 09:00–19:00 Europe/Bucharest,
-- max 10/zi, o dată per proprietar vreodată. Funcția
-- `claim_owner_first_contact` (20261218090000) verifica orele, plafonul și
-- unicitatea, dar NU ziua săptămânii: duminica, în fereastra de ore, primul
-- contact putea pleca. Aici adăugăm respingerea explicită a duminicii
-- (`outside_sunday`), înaintea verificării orelor, păstrând restul funcției
-- neschimbat: definiția curentă e citită din catalog și rescrisă cu o
-- singură inserare ancorată. Dacă ancora lipsește (funcția s-a schimbat
-- între timp), migrarea eșuează zgomotos, nu trece în tăcere. Idempotent:
-- dacă regula e deja în definiție, nu se mai schimbă nimic.
DO $$
DECLARE
  v_def text;
  v_anchor constant text :=
    '  IF v_minutes < 9 * 60 OR v_minutes >= 19 * 60 THEN';
  v_sunday constant text :=
    '  IF EXTRACT(ISODOW FROM v_today) = 7 THEN' || E'\n' ||
    '    RETURN jsonb_build_object(''allowed'', false, ''reason'', ''outside_sunday'', ''cap'', v_cap);' || E'\n' ||
    '  END IF;' || E'\n\n';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'claim_owner_first_contact';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'claim_owner_first_contact lipsește: migrarea luni–sâmbătă nu poate continua';
  END IF;

  IF position('outside_sunday' IN v_def) > 0 THEN
    RETURN;
  END IF;

  IF position(v_anchor IN v_def) = 0 THEN
    RAISE EXCEPTION 'ancora ferestrei 09:00–19:00 lipsește din claim_owner_first_contact: verificați manual înainte de aplicare';
  END IF;

  v_def := replace(v_def, v_anchor, v_sunday || v_anchor);
  EXECUTE v_def;
END $$;

REVOKE ALL ON FUNCTION public.claim_owner_first_contact(text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
