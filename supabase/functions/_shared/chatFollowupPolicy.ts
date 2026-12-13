// Chat follow-up recipients must come from verified account data, never from chat text.
// The message only expresses a request for a follow-up; it cannot choose the recipient.
export type ChatAuthUser = {
  email?: unknown;
  email_confirmed_at?: unknown;
};

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const COMPLETE_EMAIL_PATTERN = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

export function extractChatEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  return (value.match(EMAIL_PATTERN)?.[0] ?? "").toLowerCase();
}

export function resolveChatFollowupRecipient(message: unknown, user: ChatAuthUser | null | undefined): string | null {
  if (!extractChatEmail(message) || !user) return null;
  if (typeof user.email_confirmed_at !== "string" || !user.email_confirmed_at) return null;
  const accountEmail = typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  return COMPLETE_EMAIL_PATTERN.test(accountEmail) ? accountEmail : null;
}
