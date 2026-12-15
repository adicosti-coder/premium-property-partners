CREATE OR REPLACE FUNCTION public.review_agent_prompt(_id uuid, _approve boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.agent_prompts_history; s public.voice_agent_scripts; v int;
begin
  if not public.has_valid_admin_mfa() then raise exception 'Admin verification required'; end if;
  select * into r from public.agent_prompts_history where id=_id for update;
  if r.id is null or r.status <> 'pending' then raise exception 'Propunerea nu mai este în așteptare'; end if;
  if not _approve then
    update public.agent_prompts_history set status='rejected', reviewed_by=auth.uid(), reviewed_at=now() where id=_id;
    return 'rejected';
  end if;
  select * into s from public.voice_agent_scripts where id=r.script_id for update;
  if s.system_prompt is distinct from r.current_prompt then
    raise exception 'Promptul curent s-a schimbat între timp; rulați din nou re-antrenarea';
  end if;
  select coalesce(max(version_number),0)+1 into v from public.voice_agent_script_versions where script_id=s.id;
  insert into public.voice_agent_script_versions(script_id, version_number, name, system_prompt, notes, language, created_by)
    values (s.id, v, s.name, s.system_prompt, 'Înainte de auto-optimizare ' || _id, s.language, auth.uid());
  update public.voice_agent_scripts set system_prompt=r.proposed_prompt, updated_at=now() where id=s.id;
  update public.agent_prompts_history set status='approved', reviewed_by=auth.uid(), reviewed_at=now() where id=_id;
  return 'approved';
end $function$;

DROP POLICY IF EXISTS "Admins can update leads" ON public.leads;
CREATE POLICY "Admins can update leads" ON public.leads FOR UPDATE TO authenticated
  USING ((select public.has_valid_admin_mfa())) WITH CHECK ((select public.has_valid_admin_mfa()));

DROP POLICY IF EXISTS "Admins can update properties" ON public.properties;
CREATE POLICY "Admins can update properties" ON public.properties FOR UPDATE TO authenticated
  USING ((select public.has_valid_admin_mfa())) WITH CHECK ((select public.has_valid_admin_mfa()));

DROP POLICY IF EXISTS "Admins manage voice calls" ON public.voice_call_sessions;
CREATE POLICY "Admins manage voice calls" ON public.voice_call_sessions FOR ALL TO authenticated
  USING ((select public.has_valid_admin_mfa())) WITH CHECK ((select public.has_valid_admin_mfa()));

DROP POLICY IF EXISTS "restrict_select_admin_only" ON public.voice_call_sessions;
CREATE POLICY "restrict_select_admin_only" ON public.voice_call_sessions AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((select public.has_valid_admin_mfa()));