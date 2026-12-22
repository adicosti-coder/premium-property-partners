// Who may tag a saved analysis as coming from WhatsApp or attach it to a privately
// collected listing: only our own server, never a visitor's browser.
export function isServiceCaller(authorization: string | null, serviceKey: string | undefined): boolean {
  const token = (authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token || !serviceKey || token.length !== serviceKey.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ serviceKey.charCodeAt(i);
  return diff === 0;
}

export function resolveSaveScope(
  internal: boolean,
  requestedChannel: unknown,
): { channel: "web" | "whatsapp"; linkProspect: boolean } {
  if (!internal) return { channel: "web", linkProspect: false };
  return { channel: requestedChannel === "whatsapp" ? "whatsapp" : "web", linkProspect: true };
}
