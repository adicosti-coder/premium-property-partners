-- Repornirea verificării proprietarilor pe Ember (decizie Adrian, 17 dec 2026).
-- Scorul de calificare trece de pe cota gratuită Gemini (epuizată din
-- 15 dec, verificarea oprită) pe Muse Ember direct. Migrația doar
-- deblochează coada existentă: ridică pauza lăsată de cota Gemini și
-- resetează încercările anunțurilor active încă nescorate, ca stocul
-- de_verificat să reintre în verificare. Fără ștergeri, fără mesaje.
UPDATE public.prospect_auto_verify_state
SET paused = false,
    pause_reason = NULL,
    lease_until = NULL,
    updated_at = now()
WHERE id = 1
  AND paused = true
  AND (pause_reason ILIKE '%gemini%' OR pause_reason ILIKE '%cot%');

UPDATE public.prospect_listings
SET auto_verify_attempts = 0,
    auto_verify_status = NULL,
    auto_verify_last_at = NULL
WHERE is_active = true
  AND ai_scored_at IS NULL
  AND auto_verify_attempts >= 4;
