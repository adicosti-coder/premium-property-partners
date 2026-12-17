-- Deblocarea clasificării sub pragul de 85 (decizie Adrian, 16–17 dec 2026).
-- Cauza celor 67 de anunțuri `blocked_agency` din coadă (new/to_review) cu scor
-- maxim 80: `owner_sentiment = 'agentie'`, impresia scorerului de lead fără
-- prag, era criteriu de blocare în `prospect_is_agency` (oglinda SQL a
-- `isAgencyProspect`), deși regula e „sub 85 nu bloca mesajele".
-- Sentimentul rămâne semnal informativ; blocarea cere scor ≥ 85, clasificare
-- sau marcaj de agenție, lista de agenții, număr partajat ori cuvinte de
-- agenție în nume/titlu/etichete.
create or replace function public.prospect_is_agency(p prospect_listings)
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select coalesce(p.seller_type, '') in ('agentie', 'agency')
      or coalesce(p.agency_suspicion_score, 0) >= 85
      or public.agency_text_norm(p.prospect_type) in ('agentie', 'agency', 'agent', 'broker', 'agent imobiliar')
      or public.agency_text_norm(concat_ws(' ', p.contact_name, array_to_string(p.tags, ' ')))
           ~ '\m(agenti\w*|agency|agent|agenta|broker\w*|imobiliare|srl|consultant\w* imobiliar\w*)\M'
      or public.agency_text_norm(p.title)
           ~ '\m(agenti\w*|agency|agent|agenta|broker\w*|srl|consultant\w* imobiliar\w*)\M'
$function$;

-- Recalcularea cozii: statusul `blocked_agency` rămâne doar cu blocant legitim
-- (scor ≥ 85, clasificare/marcaj manual, lista de agenții, număr partajat,
-- cuvinte de agenție). Reversibil prin jurnalul `prospect_data_cleanup_log`,
-- batch `deblocare-clasificare-2026-12-17`. Niciun mesaj nu pleacă de aici:
-- `app.skip_auto_outreach` oprește triggerul de outreach pe durata update-ului.
do $$
declare
  v_ids uuid[];
begin
  perform set_config('app.skip_auto_outreach', 'on', true);

  select array_agg(p.id) into v_ids
  from public.prospect_listings p
  where p.outreach_status = 'blocked_agency'
    and p.lifecycle_status in ('new', 'to_review')
    and not public.prospect_is_agency(p)
    and p.agency_marked_at is null
    and not exists (
      select 1 from public.agency_blocklist b
      where b.phone_normalized is not null
        and p.phone_normalized is not null
        and right(regexp_replace(b.phone_normalized, '\D', '', 'g'), 9)
            = right(regexp_replace(p.phone_normalized, '\D', '', 'g'), 9)
    );

  if v_ids is null then
    return;
  end if;

  insert into public.prospect_data_cleanup_log (batch_id, listing_id, field, old_value, new_value, rule)
  select 'deblocare-clasificare-2026-12-17', p.id, 'outreach_status', p.outreach_status, null,
         'sub 85 nu bloca mesajele: owner_sentiment nu e blocant (17 dec 2026)'
  from public.prospect_listings p
  where p.id = any (v_ids)
    and not exists (
      select 1 from public.prospect_data_cleanup_log l
      where l.batch_id = 'deblocare-clasificare-2026-12-17'
        and l.listing_id = p.id and l.field = 'outreach_status'
    );

  insert into public.prospect_data_cleanup_log (batch_id, listing_id, field, old_value, new_value, rule)
  select 'deblocare-clasificare-2026-12-17', p.id, 'outreach_error', p.outreach_error, null,
         'sub 85 nu bloca mesajele: owner_sentiment nu e blocant (17 dec 2026)'
  from public.prospect_listings p
  where p.id = any (v_ids) and p.outreach_error is not null
    and not exists (
      select 1 from public.prospect_data_cleanup_log l
      where l.batch_id = 'deblocare-clasificare-2026-12-17'
        and l.listing_id = p.id and l.field = 'outreach_error'
    );

  update public.prospect_listings p
  set outreach_status = null,
      outreach_error = null,
      outreach_status_at = now()
  where p.id = any (v_ids)
    and p.outreach_status = 'blocked_agency';
end $$;
