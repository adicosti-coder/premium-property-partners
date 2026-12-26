-- Link din articolul „Peste 7 camere în regim hotelier” spre calculatorul
-- PFA versus SRL (/calculator-pfa-srl, publicat în PR #223).
-- Idempotent: garda content NOT LIKE '%calculator-pfa-srl%' face reaplicarea
-- fără efect, deci linkul nu se dublează; restul articolului rămâne neatins.
UPDATE public.blog_articles
SET content = replace(
      content,
      'apoi faceți calculul de formă de organizare pe cifrele dumneavoastră, cu contabilul.',
      'apoi faceți calculul de formă de organizare pe cifrele dumneavoastră în [calculatorul PFA versus SRL](https://realtrust.ro/calculator-pfa-srl) și validați rezultatul cu contabilul.'
    ),
    updated_at = now()
WHERE slug = 'forma-organizare-peste-7-camere-regim-hotelier'
  AND content NOT LIKE '%calculator-pfa-srl%';
