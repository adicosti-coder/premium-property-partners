-- ROI-ul stocat recalculat pe definiția unică a lui „net” (decizia lui
-- Adrian, 18 dec 2026): aceeași formulă ca `calculateInvestmentRoi` din
-- src/lib/yieldDisplay.ts, folosită la scrierea din Admin — ocupare 70%,
-- canale 15%, utilități estimate 120 €/lună, administrare Standard 20% din
-- încasările nete Booking/Airbnb, impozit ilustrativ 7% pe venitul rămas.
-- Se recalculează perechea stocată roi_percentage + estimated_revenue
-- (net–brut €/lună) din tarif și capital, pentru toate proprietățile cu
-- ROI stocat și date valide. Afișarea publică rămâne plafonată la 9,4%
-- prin yieldDisplay.ts; valorile stocate rămân exacte, interne.
--
-- Excepția aprobată de 11,0% (decizia lui Adrian, 9 dec 2026) e păstrată
-- conștient: rândurile aflate la exact 11,0% nu sunt atinse. La data
-- migrației sunt două astfel de rânduri active în catalogul de investiții;
-- ambele rămân, până când Adrian confirmă care e anunțul aprobat.
--
-- Reversibil și logat: fiecare rând schimbat intră în
-- property_roi_recalculation_log cu valorile vechi și noi, pe lotul
-- 'roi-definitie-unica-net-2026-12-18'. Revenirea se face din log:
--   UPDATE public.properties p
--   SET roi_percentage = l.old_roi_percentage,
--       estimated_revenue = l.old_estimated_revenue
--   FROM public.property_roi_recalculation_log l
--   WHERE l.property_id = p.id
--     AND l.batch = 'roi-definitie-unica-net-2026-12-18';

CREATE TABLE IF NOT EXISTS public.property_roi_recalculation_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch text NOT NULL,
  property_id uuid NOT NULL,
  slug text,
  old_roi_percentage text,
  new_roi_percentage text,
  old_estimated_revenue text,
  new_estimated_revenue text,
  nightly_rate numeric,
  capital numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.property_roi_recalculation_log ENABLE ROW LEVEL SECURITY;
-- Fără politici publice: logul e intern, citibil doar cu service role.

WITH recalculated AS (
  SELECT
    p.id,
    p.slug,
    p.roi_percentage AS old_roi,
    p.estimated_revenue AS old_revenue,
    p.base_price_per_night AS nightly_rate,
    p.capital_necesar AS capital,
    -- brut lunar = tarif × 30 × 70%; net = (brut × 0,68 − 120) × 0,93
    -- (0,68 = 1 − canale 15% − administrare 20% din încasările nete)
    (p.base_price_per_night * 30 * 0.70) AS monthly_gross,
    ((p.base_price_per_night * 30 * 0.70) * 0.68 - 120) * 0.93 AS monthly_net
  FROM public.properties p
  WHERE p.roi_percentage IS NOT NULL
    AND btrim(p.roi_percentage) <> ''
    AND p.base_price_per_night > 0
    AND p.capital_necesar > 0
    -- Excepția de 11,0% rămâne neatinsă (vezi antetul migrației).
    AND abs(replace(replace(btrim(p.roi_percentage), '%', ''), ',', '.')::numeric - 11.0) >= 0.05
    AND NOT EXISTS (
      SELECT 1 FROM public.property_roi_recalculation_log l
      WHERE l.property_id = p.id
        AND l.batch = 'roi-definitie-unica-net-2026-12-18'
    )
),
formatted AS (
  SELECT
    *,
    replace(to_char(round(monthly_net * 12 / capital * 100, 1), 'FM999990.0'), '.', ',') || '%' AS new_roi,
    round(monthly_net)::bigint::text || '–' || round(monthly_gross)::bigint::text || ' €/lună' AS new_revenue
  FROM recalculated
),
logged AS (
  INSERT INTO public.property_roi_recalculation_log (
    batch, property_id, slug, old_roi_percentage, new_roi_percentage,
    old_estimated_revenue, new_estimated_revenue, nightly_rate, capital
  )
  SELECT
    'roi-definitie-unica-net-2026-12-18', id, slug, old_roi, new_roi,
    old_revenue, new_revenue, nightly_rate, capital
  FROM formatted
  RETURNING property_id
)
UPDATE public.properties p
SET roi_percentage = f.new_roi,
    estimated_revenue = f.new_revenue
FROM formatted f
WHERE p.id = f.id;
