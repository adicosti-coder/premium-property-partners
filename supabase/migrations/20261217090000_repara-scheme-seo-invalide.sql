-- Repararea celor 5 scheme JSON-LD chiar invalide din seo_overrides
-- (decizie Adrian, 17 dec 2026), găsite la revalidarea proaspătă după ce
-- validatorul a fost reparat să citească domeniul fără www, nu redirectul.
--
-- /blog, /imobiliare-timisoara/dumbravita, /piata-imobiliara-timisoara:
--   mainEntityOfPage (WebPage) fără "name" — se completează cu titlul
--   paginii deja aprobat în override (fallback: headline, apoi RealTrust).
-- /complexe, /imobiliare:
--   brand (Organization) fără "url" — se completează cu domeniul canonic.
--
-- Idempotent și îngrădit: atinge doar rândurile unde câmpul lipsește încă.
-- Avertismentele de pe /calculator-randament și /despre-noi erau
-- fals-pozitive ale validatorului (referințe doar cu @id), reparate în cod,
-- fără schimbare de date. Nicio cifră sau termen nou.

UPDATE public.seo_overrides
SET json_ld = jsonb_set(
      json_ld,
      '{mainEntityOfPage,name}',
      to_jsonb(coalesce(nullif(title, ''), nullif(json_ld ->> 'headline', ''), 'RealTrust')),
      true
    )
WHERE url_path IN ('/blog', '/imobiliare-timisoara/dumbravita', '/piata-imobiliara-timisoara')
  AND json_ld -> 'mainEntityOfPage' ->> '@type' = 'WebPage'
  AND coalesce(json_ld -> 'mainEntityOfPage' ->> 'name', '') = '';

UPDATE public.seo_overrides
SET json_ld = jsonb_set(json_ld, '{brand,url}', '"https://realtrust.ro"'::jsonb, true)
WHERE url_path = '/complexe'
  AND json_ld -> 'brand' ->> '@type' = 'Organization'
  AND coalesce(json_ld -> 'brand' ->> 'url', '') = '';

UPDATE public.seo_overrides
SET json_ld = jsonb_set(json_ld, ARRAY['@graph', '0', 'brand', 'url'], '"https://realtrust.ro"'::jsonb, true)
WHERE url_path = '/imobiliare'
  AND json_ld -> '@graph' -> 0 -> 'brand' ->> '@type' = 'Organization'
  AND coalesce(json_ld -> '@graph' -> 0 -> 'brand' ->> 'url', '') = '';
