/** Diagnostics retain event metadata only, never speech or model output. */
export async function logLanguageViolation(
  supabase: any,
  sessionId: string | null,
  turn: number,
  reason: "english_in_turn" | "language_test",
) {
  const safeReason = reason === "english_in_turn" || reason === "language_test"
    ? reason : "language_violation";
  const safeTurn = Number.isSafeInteger(turn) && turn >= 0 ? turn : 0;
  console.warn(`[lang-guard] BLOCKED non-RO reply turn=${safeTurn} reason=${safeReason}`);
  try {
    const { error } = await supabase.from("voice_agent_language_violations").insert({
      session_id: sessionId,
      turn: safeTurn,
      raw_reply: null,
      reason: safeReason,
    });
    if (error) console.warn("[lang-guard] could not persist violation");
  } catch {
    // Never expose database errors, which can contain attempted row values.
    console.warn("[lang-guard] could not persist violation");
  }
}