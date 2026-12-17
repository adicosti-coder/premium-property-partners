-- Automatizarea mesajelor către proprietari (decizie Adrian, 17 dec 2026).
-- Comutator fail-closed, implicit oprit: rândul există cu valoarea
-- 'disabled', deci nimic nu pleacă până la activarea explicită a lui Adrian
-- (valoarea devine 'enabled'). Idempotent: nu suprascrie o valoare existentă.
INSERT INTO public.app_settings (key, value)
VALUES ('owner_outreach_automation', 'disabled')
ON CONFLICT (key) DO NOTHING;
