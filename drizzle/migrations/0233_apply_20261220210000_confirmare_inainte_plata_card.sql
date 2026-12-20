-- Confirmarea lui Adrian înainte de plata cu cardul (20 Dec 2026).
-- Cererea ajunge întâi la Adrian; plata se deschide doar după confirmarea
-- lui, cu tariful confirmat de el (evită suprapunerile și tariful greșit).
-- Reversible: drop the added columns.

ALTER TABLE public.booking_requests
  ADD COLUMN IF NOT EXISTS owner_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS owner_confirmed_by uuid,
  ADD COLUMN IF NOT EXISTS confirmed_total numeric(10,2),
  ADD COLUMN IF NOT EXISTS payment_link_sent_at timestamptz;

COMMENT ON COLUMN public.booking_requests.owner_confirmed_at IS
  'Momentul confirmării de către Adrian; plata cu cardul se deschide doar după.';
COMMENT ON COLUMN public.booking_requests.confirmed_total IS
  'Totalul confirmat de Adrian (EUR); acesta se încasează cu cardul, nu totalul estimat.';
