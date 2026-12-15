// Guide emails go only to an address whose request just passed the anti-robot
// check in `subscribe-newsletter`: that function records a short-lived grant,
// `send-guest-guide-email` consumes it once. Keys are hashed, never the address.
const SCOPE = "guest-guide-email";
const TTL_MS = 10 * 60_000;

// deno-lint-ignore no-explicit-any
type Db = { from: (table: string) => any };

export async function guestGuideGrantKey(email: string): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function grantGuestGuideEmail(db: Db, email: string): Promise<void> {
  const key = await guestGuideGrantKey(email);
  const { error } = await db.from("request_idempotency").upsert(
    { scope: SCOPE, key, response: null, expires_at: new Date(Date.now() + TTL_MS).toISOString() },
    { onConflict: "scope,key" },
  );
  if (error) console.error("guest guide grant failed:", error.code);
}

export async function consumeGuestGuideEmail(db: Db, email: string): Promise<boolean> {
  const key = await guestGuideGrantKey(email);
  const { data, error } = await db.from("request_idempotency").delete()
    .eq("scope", SCOPE).eq("key", key).gt("expires_at", new Date().toISOString()).select("key");
  if (error) console.error("guest guide grant lookup failed:", error.code);
  return !error && Array.isArray(data) && data.length > 0;
}
