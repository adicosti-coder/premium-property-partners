-- Andrei citește anunțul și pozele și personalizează mesajul către
-- proprietar (decizie Adrian, 17 dec 2026). Cache-ul generării: o singură
-- chemare de model per anunț, reutilizată la trimitere și la răspuns.
-- Coloane noi, fără ștergeri, fără mesaje trimise de migrație.
ALTER TABLE public.prospect_listings
  ADD COLUMN IF NOT EXISTS andrei_message_note text,
  ADD COLUMN IF NOT EXISTS andrei_continuation_message text,
  ADD COLUMN IF NOT EXISTS andrei_message_model text,
  ADD COLUMN IF NOT EXISTS andrei_message_generated_at timestamptz;

COMMENT ON COLUMN public.prospect_listings.andrei_message_note IS
  'Observația verificată a lui Andrei despre apartament (din anunț și poze), fără cifre; intră în parametrul {{1}} al șablonului Meta aprobat.';
COMMENT ON COLUMN public.prospect_listings.andrei_continuation_message IS
  'Mesajul personalizat de continuare după răspunsul proprietarului, cu gărzi pe cifrele aprobate.';
