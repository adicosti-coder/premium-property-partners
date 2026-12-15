-- 1. Unpublished owner listings: admin access requires a live verification session.
DROP POLICY IF EXISTS "Admins can read all owner listings" ON public.owner_public_listings;
CREATE POLICY "Admins can read all owner listings" ON public.owner_public_listings FOR SELECT TO authenticated
  USING ((select public.has_valid_admin_mfa()));

DROP POLICY IF EXISTS "Admins can insert owner listings" ON public.owner_public_listings;
CREATE POLICY "Admins can insert owner listings" ON public.owner_public_listings FOR INSERT TO authenticated
  WITH CHECK ((select public.has_valid_admin_mfa()));

DROP POLICY IF EXISTS "Admins can update owner listings" ON public.owner_public_listings;
CREATE POLICY "Admins can update owner listings" ON public.owner_public_listings FOR UPDATE TO authenticated
  USING ((select public.has_valid_admin_mfa())) WITH CHECK ((select public.has_valid_admin_mfa()));

DROP POLICY IF EXISTS "Admins can delete owner listings" ON public.owner_public_listings;
CREATE POLICY "Admins can delete owner listings" ON public.owner_public_listings FOR DELETE TO authenticated
  USING ((select public.has_valid_admin_mfa()));

-- 2. Admin email code: burned after 5 wrong guesses, checked atomically.
ALTER TABLE public.admin_otp_codes ADD COLUMN IF NOT EXISTS failed_attempts integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.consume_admin_otp(_user_id uuid, _code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.admin_otp_codes;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into r from public.admin_otp_codes
   where user_id = _user_id and used = false and expires_at >= now()
   order by created_at desc limit 1 for update;
  if r.id is null then return 'invalid'; end if;
  if r.code = _code then
    update public.admin_otp_codes set used = true where id = r.id;
    return 'valid';
  end if;
  update public.admin_otp_codes
     set failed_attempts = failed_attempts + 1, used = (failed_attempts + 1 >= 5)
   where id = r.id;
  return case when r.failed_attempts + 1 >= 5 then 'locked' else 'invalid' end;
end $function$;

REVOKE ALL ON FUNCTION public.consume_admin_otp(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_admin_otp(uuid, text) TO service_role;

-- 3. Appointment status: only internal server calls and administrators may set it;
--    visitors (signed in or not) always start as pending and cannot change it.
CREATE OR REPLACE FUNCTION public.guard_chatbot_appointment_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated')
     or public.has_role(auth.uid(), 'admin'::app_role) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.confirmation_sent_at := null;
    new.reminder_sent_at := null;
  else
    new.status := old.status;
    new.confirmation_sent_at := old.confirmation_sent_at;
    new.reminder_sent_at := old.reminder_sent_at;
  end if;
  return new;
end;
$function$;