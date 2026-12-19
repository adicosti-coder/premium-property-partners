-- Rezervare directă cu card + DIRECT5 în total (Adrian, 19 Dec 2026).
-- Payment columns on booking_requests; DIRECT5 row kept active at 5%
-- (canonical value lives in directBookingPricing, this keeps DB in sync).
-- Reversible: drop the added columns; DIRECT5 row predates this migration.

ALTER TABLE public.booking_requests
  ADD COLUMN IF NOT EXISTS payment_status text,
  ADD COLUMN IF NOT EXISTS stripe_session_id text,
  ADD COLUMN IF NOT EXISTS stripe_customer_id text,
  ADD COLUMN IF NOT EXISTS payment_intent_id text,
  ADD COLUMN IF NOT EXISTS payment_amount_cents integer,
  ADD COLUMN IF NOT EXISTS payment_currency text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS refund_amount_cents integer;

CREATE INDEX IF NOT EXISTS booking_requests_stripe_session_idx
  ON public.booking_requests (stripe_session_id);

INSERT INTO public.discount_codes (code, description, discount_type, discount_value, min_booking_nights, is_active)
VALUES ('DIRECT5', 'Cod promoțional rezervare directă - 5% discount', 'percentage', 5, 1, true)
ON CONFLICT (code) DO UPDATE
  SET discount_type = 'percentage',
      discount_value = 5,
      min_booking_nights = 1,
      is_active = true,
      valid_until = NULL,
      max_uses = NULL,
      updated_at = now();
