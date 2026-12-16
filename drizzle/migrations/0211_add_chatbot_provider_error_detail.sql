-- Provider error body for Andrei failures, sanitized and truncated in code.
-- Stores the provider's own error text only, never visitor/conversation data.
alter table public.chatbot_error_events
  add column if not exists provider_error_detail text;
