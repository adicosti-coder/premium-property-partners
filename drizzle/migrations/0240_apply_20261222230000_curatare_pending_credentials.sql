-- Curățarea stării pending_credentials (Adrian, 22 dec 2026).
-- Starea era din epoca apelului automat Twilio: rândurile blocate acolo
-- revin la 'new', fără sesiune de apel atașată. Valoarea de enum rămâne
-- în tip (Postgres nu o poate șterge simplu), dar codul nu o mai scrie.
UPDATE public.prospect_listings
SET lifecycle_status = 'new',
    auto_call_triggered_at = NULL,
    voice_call_session_id = NULL
WHERE lifecycle_status = 'pending_credentials';

DROP INDEX IF EXISTS public.idx_prospect_listings_pending_creds;
