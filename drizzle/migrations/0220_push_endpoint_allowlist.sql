ALTER TABLE public.push_subscriptions
  ADD CONSTRAINT push_subscriptions_endpoint_push_service
  CHECK (
    length(endpoint) <= 2048
    AND endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)?push\.services\.mozilla\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com|([a-z0-9-]+\.)?push\.apple\.com)/'
  );