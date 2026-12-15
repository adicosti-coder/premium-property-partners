-- Read-only permission regression: owner consent records require a verified admin session.
SELECT
  1 / CASE WHEN EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'wa_publish_consents'
      AND policyname = 'Admins manage publish consents'
      AND cmd = 'ALL' AND roles = ARRAY['authenticated']::name[]
      AND position('has_valid_admin_mfa()' in coalesce(qual, '')) > 0
      AND position('has_valid_admin_mfa()' in coalesce(with_check, '')) > 0
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'wa_publish_consents'
      AND permissive = 'PERMISSIVE'
      AND (roles <> ARRAY['authenticated']::name[]
        OR position('has_valid_admin_mfa()' in coalesce(qual, '')) = 0
        OR position('has_valid_admin_mfa()' in coalesce(with_check, '')) = 0)
  ) THEN 1 ELSE 0 END AS publish_consents_require_verified_admin;
