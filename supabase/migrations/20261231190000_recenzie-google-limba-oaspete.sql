-- Cererea Google în limba oaspetelui (Adrian, 31 Dec 2026): țara/limba
-- din PMS doar pentru eligibili (ca emailul); altfel engleză.
-- Suprimarea STOP rămâne respectată înainte de trimitere.
ALTER TABLE public.pms_departures
  ADD COLUMN IF NOT EXISTS guest_country text,
  ADD COLUMN IF NOT EXISTS guest_language text;
COMMENT ON COLUMN public.pms_departures.guest_country IS
  'Țara oaspetelui din PMS, doar pentru eligibili; alege limba cererii Google.';
COMMENT ON COLUMN public.pms_departures.guest_language IS
  'Limba rezervării din PMS, doar pentru eligibili; prioritate față de țară.';
