-- NordOne și GREEN FOREST (Denya) ies din portofoliu (decizia lui Adrian,
-- 20 dec 2026: „17 cazări, scoatem NordOne și Denya peste tot”).
-- Rândurile rămân în bază, inactive (is_active = false), ca în catalogul
-- static (isActive: false) — nimic nu se șterge definitiv.
--
-- Reversibil și logat: valorile vechi intră în
-- property_portfolio_exit_log, pe lotul
-- 'iesire-nordone-green-forest-2026-12-20'. Revenirea din log:
--   UPDATE public.properties p
--   SET is_active = l.old_is_active
--   FROM public.property_portfolio_exit_log l
--   WHERE l.property_id = p.id
--     AND l.batch = 'iesire-nordone-green-forest-2026-12-20';

CREATE TABLE IF NOT EXISTS public.property_portfolio_exit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch text NOT NULL,
  property_id uuid NOT NULL,
  slug text,
  old_is_active boolean,
  new_is_active boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.property_portfolio_exit_log ENABLE ROW LEVEL SECURITY;
-- Fără politici publice: logul e intern, citibil doar cu service role.

WITH exited AS (
  SELECT p.id, p.slug, p.is_active AS old_is_active
  FROM public.properties p
  WHERE p.slug IN ('nordone-apart-hotel-premium', 'green-forest-apart-hotel')
    AND p.is_active IS DISTINCT FROM false
    AND NOT EXISTS (
      SELECT 1 FROM public.property_portfolio_exit_log l
      WHERE l.property_id = p.id
        AND l.batch = 'iesire-nordone-green-forest-2026-12-20'
    )
),
logged AS (
  INSERT INTO public.property_portfolio_exit_log (batch, property_id, slug, old_is_active, new_is_active)
  SELECT 'iesire-nordone-green-forest-2026-12-20', id, slug, old_is_active, false
  FROM exited
  RETURNING property_id
)
UPDATE public.properties p
SET is_active = false
FROM logged l
WHERE p.id = l.property_id;
