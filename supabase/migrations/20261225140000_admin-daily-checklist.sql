-- Sincronizarea bifării checklistului zilnic din Admin între dispozitive.
-- O singură linie per zi (Europe/Bucharest, cheia vine din client);
-- bifările locale rămân funcționale înainte de migrare sau fără rețea.
CREATE TABLE IF NOT EXISTS public.admin_daily_checklist (
  day date PRIMARY KEY,
  checked_steps text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_daily_checklist ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view daily checklist"
ON public.admin_daily_checklist
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert daily checklist"
ON public.admin_daily_checklist
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update daily checklist"
ON public.admin_daily_checklist
FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));
