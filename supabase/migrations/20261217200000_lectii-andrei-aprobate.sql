-- Lecțiile lui Andrei unificate pe toate canalele (decizie Adrian,
-- 17 dec 2026): maximum 5 lecții, doar aprobate de Adrian, fără
-- auto-aplicare. Lecțiile active aplicate automat (neaprobate) trec în
-- așteptarea aprobării; ele nu mai ajung pe voce, site, WhatsApp sau
-- mesajele către proprietari până la aprobare în Admin (Training Lab).
-- Reversibil: aprobarea din Admin le reactivează una câte una.

update public.voice_agent_playbook_addendum
set is_active = false,
    awaiting_approval = true,
    applied_at = null
where auto_applied = true
  and is_active = true;

-- Plafonul de 5 lecții aprobate: dacă au rămas mai multe active aprobate,
-- cele mai vechi peste plafon se dezactivează (selecția din cod oricum
-- citește maximum 5, cele mai noi).
update public.voice_agent_playbook_addendum
set is_active = false
where id in (
  select id
  from public.voice_agent_playbook_addendum
  where is_active = true
    and awaiting_approval = false
  order by created_at desc
  offset 5
);
