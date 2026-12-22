-- Apăsările pe butoane WhatsApp (Adrian, 22 dec 2026): butonul apăsat se
-- înregistrează ca atare în wa_messages, deosebit de textul liber, și apare
-- marcat în firul de conversație din Admin, cu ora mesajului.
ALTER TABLE public.wa_messages
  ADD COLUMN IF NOT EXISTS message_type text,
  ADD COLUMN IF NOT EXISTS button_id text,
  ADD COLUMN IF NOT EXISTS button_title text;

COMMENT ON COLUMN public.wa_messages.button_title IS
  'Titlul butonului apăsat de proprietar/client (ex. DA, publicați / Am o întrebare / Nu doresc); null la text liber.';
