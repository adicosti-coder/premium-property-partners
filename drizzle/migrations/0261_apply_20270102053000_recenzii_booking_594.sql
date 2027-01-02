-- Cifra aprobată Booking.com actualizată (Adrian, 2 ian 2027, din contul
-- Booking.com: 9,7 scor de gazdă din 594 evaluări): articolele blog deja
-- publicate trec de la 587 la 594 de recenzii. Idempotent: reaplicarea nu
-- mai găsește textul vechi și nu schimbă nimic.
UPDATE public.blog_articles
SET
  content = replace(content, '587 de recenzii', '594 de recenzii'),
  excerpt = replace(excerpt, '587 de recenzii', '594 de recenzii'),
  meta_description = replace(meta_description, '587 de recenzii', '594 de recenzii'),
  updated_at = now()
WHERE content LIKE '%587 de recenzii%'
   OR excerpt LIKE '%587 de recenzii%'
   OR meta_description LIKE '%587 de recenzii%';
