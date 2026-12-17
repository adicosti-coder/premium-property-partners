// Fail-closed Cloudflare Turnstile check for public handlers that send e-mail or store bookings.
export type TurnstileOutcome = "ok" | "missing" | "failed" | "unavailable";

export async function checkTurnstile(
  token: unknown,
  secret: string | undefined | null,
  fetchImpl: typeof fetch = fetch,
): Promise<TurnstileOutcome> {
  if (typeof token !== "string" || token.length < 10 || token.length > 4096) return "missing";
  if (!secret) return "unavailable";
  try {
    const form = new FormData();
    form.append("secret", secret);
    form.append("response", token);
    const res = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
    });
    if (!res.ok) return "unavailable";
    const result = await res.json();
    return result?.success === true ? "ok" : "failed";
  } catch {
    return "unavailable";
  }
}

/** HTTP status + fixed error code for a rejected check. */
export function turnstileRejection(outcome: Exclude<TurnstileOutcome, "ok">): { status: number; error: string } {
  return outcome === "unavailable"
    ? { status: 503, error: "verification_unavailable" }
    : { status: 403, error: "verification_required" };
}
