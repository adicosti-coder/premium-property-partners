-- Completare 587 -> 594 recenzii Booking.com în blog (Adrian, 2 ian 2027).
-- Migrarea 20270102053000 a înlocuit doar varianta '587 de recenzii' în
-- content/excerpt/meta_description. Verificarea live a găsit reziduu în
-- articolul retrospectiva-2026: 'din 587 recenzii' în content și
-- 'din 587 de recenzii' în faq_items (FAQ/schema). Această migrare acoperă
-- toate variantele și toate coloanele text ale blog_articles, inclusiv
-- faq_items, content_en și excerpt_en. Nu atinge sume (ex. 587 € din
-- articolul IRCC): înlocuiește doar 587 urmat de recenzii/evaluări/reviews.
-- Idempotent: reaplicarea nu mai găsește textul vechi.
UPDATE public.blog_articles
SET
  title = replace(replace(replace(replace(replace(replace(title,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  title_en = replace(replace(replace(replace(replace(replace(title_en,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  excerpt = replace(replace(replace(replace(replace(replace(excerpt,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  excerpt_en = replace(replace(replace(replace(replace(replace(excerpt_en,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  content = replace(replace(replace(replace(replace(replace(content,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  content_en = replace(replace(replace(replace(replace(replace(content_en,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  meta_title = replace(replace(replace(replace(replace(replace(meta_title,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  meta_description = replace(replace(replace(replace(replace(replace(meta_description,
    '587 de recenzii', '594 de recenzii'),
    '587 recenzii', '594 recenzii'),
    '587 de evaluări', '594 de evaluări'),
    '587 evaluări', '594 evaluări'),
    '587 verified reviews', '594 verified reviews'),
    '587 reviews', '594 reviews'),
  faq_items = CASE WHEN faq_items IS NULL THEN NULL ELSE
    replace(replace(replace(replace(replace(replace(faq_items::text,
      '587 de recenzii', '594 de recenzii'),
      '587 recenzii', '594 recenzii'),
      '587 de evaluări', '594 de evaluări'),
      '587 evaluări', '594 evaluări'),
      '587 verified reviews', '594 verified reviews'),
      '587 reviews', '594 reviews')::jsonb END,
  updated_at = now()
WHERE (coalesce(title, '') || ' ' || coalesce(title_en, '') || ' ' ||
         coalesce(excerpt, '') || ' ' || coalesce(excerpt_en, '') || ' ' ||
         coalesce(content, '') || ' ' || coalesce(content_en, '') || ' ' ||
         coalesce(meta_title, '') || ' ' || coalesce(meta_description, '') || ' ' ||
         coalesce(faq_items::text, ''))
        ~ '587 (de )?(recenzii|evaluări|verified reviews|reviews)';
