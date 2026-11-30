/** Subscription verification accepts only the configured server-side secret. */
export function verifyWhatsAppSubscription(url: URL, configuredToken: string | undefined): Response {
  if (!configuredToken) return new Response("Webhook not configured", { status: 503 });
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode !== "subscribe" || !token || token !== configuredToken || !challenge) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(challenge, { status: 200 });
}