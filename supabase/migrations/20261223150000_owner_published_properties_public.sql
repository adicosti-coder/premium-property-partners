-- Lista publică de anunțuri ale proprietarilor, aliniată cu proprietățile
-- efectiv publice: acord publicat și nerevocat, proprietate activă și fără
-- needs_review. Anunțurile nereconfirmate (needs_review) rămân ascunse.
-- Vederea expune doar câmpuri publice, fără date de contact.
CREATE OR REPLACE VIEW public.owner_published_properties_public AS
SELECT
  p.id,
  p.slug,
  p.name AS title,
  p.description_ro AS description,
  p.capital_necesar AS price,
  COALESCE(pl.currency, 'EUR') AS currency,
  COALESCE(pl.zone, p.location) AS zone,
  COALESCE(p.rooms, pl.rooms) AS rooms,
  p.size,
  COALESCE(p.image_path, p.images[1]) AS image_url,
  pl.source_url,
  COALESCE(pl.source_platform, p.source_platform) AS source_platform,
  c.published_at,
  p.listing_type AS transaction_type
FROM public.wa_publish_consents c
JOIN public.properties p ON p.id = c.property_id
LEFT JOIN public.prospect_listings pl ON pl.id = c.prospect_listing_id
WHERE c.status = 'published'
  AND c.revoked_at IS NULL
  AND p.is_active = true
  AND COALESCE(p.needs_review, false) = false
  AND p.slug IS NOT NULL;

REVOKE ALL ON public.owner_published_properties_public FROM PUBLIC;
GRANT SELECT ON public.owner_published_properties_public TO anon, authenticated;
