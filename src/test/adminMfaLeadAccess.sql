-- Read-only permission regression. Fails if a permissive lead-read policy
-- omits the server-side second check or grants reads to public/anon.
SELECT
  1 / CASE WHEN (
    SELECT count(*) FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'leads'
      AND cmd IN ('SELECT', 'ALL') AND permissive = 'PERMISSIVE'
  ) = 1 AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'leads'
      AND cmd IN ('SELECT', 'ALL') AND permissive = 'PERMISSIVE'
      AND (roles <> ARRAY['authenticated']::name[]
        OR position('has_valid_admin_mfa()' in coalesce(qual, '')) = 0)
  ) THEN 1 ELSE 0 END AS lead_reads_require_verified_admin;