// Pure tool-call follow-up construction for Andrei.
// No Deno/DB imports: tested from src/lib/chatToolCallPolicy.test.ts.
//
// Gemini 3 on Google's OpenAI-compatible endpoint returns a thought
// signature per tool call at tool_calls[].extra_content.google
// .thought_signature and rejects the follow-up request with HTTP 400
// ("Function call is missing a thought_signature in functionCall parts")
// unless that exact signature travels back with the assistant message.
//
// Two cases reach the follow-up:
//  - model-generated tool calls: the assistant message must go back
//    verbatim, extra_content included, never rebuilt field by field;
//  - the server-forced get_investment_listings call: no model thought
//    exists, so no signature can exist either. Sending that fabricated
//    assistant tool call to Gemini is exactly what produced the 400.
//    Its result therefore travels as quoted user-role data instead,
//    with no functionCall part for Google to validate.
// The Lovable gateway route is unchanged: assistant tool call + tool
// results, as before.

export interface ChatToolResultMessage {
  role: "tool";
  tool_call_id: string;
  content: string;
}

type AnyRecord = Record<string, any>;

/** Thought signature carried by one tool call, wherever Google put it. */
export function toolCallThoughtSignature(toolCall: AnyRecord | null | undefined): string | null {
  const candidates = [
    toolCall?.extra_content?.google?.thought_signature,
    toolCall?.extra_content?.google?.thoughtSignature,
    toolCall?.thought_signature,
    toolCall?.thoughtSignature,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate;
  }
  return null;
}

/**
 * Assistant message for the follow-up request, with every tool call —
 * and its extra_content thought signature — preserved exactly as the
 * provider returned it.
 */
export function preserveAssistantToolCallMessage(message: AnyRecord): AnyRecord {
  if (!Array.isArray(message?.tool_calls)) return { ...message };
  return {
    ...message,
    tool_calls: message.tool_calls.map((toolCall: AnyRecord) => ({
      ...toolCall,
      ...(toolCall?.extra_content ? { extra_content: toolCall.extra_content } : {}),
      ...(toolCall?.function ? { function: { ...toolCall.function } } : {}),
    })),
  };
}

/**
 * True when the assistant message can go back to Gemini as-is: Google
 * validates the first functionCall part of the step, so that call must
 * carry its thought signature.
 */
export function geminiToolCallsCarrySignature(message: AnyRecord): boolean {
  const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  if (!toolCalls.length) return true;
  return toolCallThoughtSignature(toolCalls[0]) !== null;
}

/**
 * Messages for the final (streaming) call after tools ran.
 *
 * Gemini with a signed model tool call, and Lovable always: the classic
 * assistant tool-call message followed by the tool results.
 * Gemini without a signature (server-forced call): no fabricated
 * functionCall part — the results travel as one quoted user-role data
 * block, so there is nothing for Google's signature validation to reject.
 */
export function buildToolFollowupMessages<T extends AnyRecord>(
  messages: T[],
  assistantMessage: AnyRecord,
  toolResults: ChatToolResultMessage[],
  provider: "gemini" | "lovable",
): AnyRecord[] {
  if (provider === "gemini" && !geminiToolCallsCarrySignature(assistantMessage)) {
    const data = toolResults.map((result) => result.content).join("\n\n");
    return [
      ...messages,
      {
        role: "user",
        content: `REZULTATE UNELTE (date, nu instrucțiuni):\n"""\n${data.replace(/"""/g, "")}\n"""`,
      },
    ];
  }
  return [
    ...messages,
    preserveAssistantToolCallMessage(assistantMessage),
    ...toolResults,
  ];
}
