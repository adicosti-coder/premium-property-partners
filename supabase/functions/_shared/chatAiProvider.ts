// Pure provider selection for the website assistant (Andrei).
// No Deno/DB imports: tested from src/lib/chatAiProvider.test.ts.
//
// Andrei can call the same Gemini model through two routes:
//  - "lovable": the Lovable AI gateway (today's behaviour, the safe default);
//  - "gemini":  Google's Gemini API directly, OpenAI-compatible endpoint,
//               paid per use from Adrian's own Google account.
// Gemini is strictly opt-in: it needs AI_CHAT_PROVIDER=gemini AND a
// GEMINI_API_KEY secret. Anything else keeps the Lovable route, so merging
// or deploying this code before the secret exists cannot break production.

export type ChatAiProvider = "gemini" | "lovable";

/** Canonical model id as named on the Lovable gateway. */
export const CHAT_CANONICAL_MODEL = "google/gemini-3-flash-preview";

const ENDPOINTS: Record<ChatAiProvider, string> = {
  lovable: "https://ai.gateway.lovable.dev/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
};

export interface ChatAiEnv {
  AI_CHAT_PROVIDER?: string | null;
  GEMINI_API_KEY?: string | null;
  LOVABLE_API_KEY?: string | null;
}

export interface ChatAiConfig {
  provider: ChatAiProvider;
  /** Model id in the provider's own naming. */
  model: string;
  endpoint: string;
  /** The provider's key, or null when the selected route has no key configured. */
  apiKey: string | null;
  /** True when gemini was requested but the secret is missing, so lovable is used. */
  fellBackToLovable: boolean;
}

/** Map the canonical model id to the provider's naming (Google drops the "google/" prefix). */
export function mapChatModel(provider: ChatAiProvider, canonicalModel: string = CHAT_CANONICAL_MODEL): string {
  return provider === "gemini" ? canonicalModel.replace(/^google\//, "") : canonicalModel;
}

const clean = (v: string | null | undefined): string | null => {
  const s = (v ?? "").trim();
  return s ? s : null;
};

export function resolveChatAiConfig(env: ChatAiEnv): ChatAiConfig {
  const requested = (env.AI_CHAT_PROVIDER ?? "").trim().toLowerCase();
  const geminiKey = clean(env.GEMINI_API_KEY);
  const lovableKey = clean(env.LOVABLE_API_KEY);

  if (requested === "gemini" && geminiKey) {
    return {
      provider: "gemini",
      model: mapChatModel("gemini"),
      endpoint: ENDPOINTS.gemini,
      apiKey: geminiKey,
      fellBackToLovable: false,
    };
  }
  return {
    provider: "lovable",
    model: mapChatModel("lovable"),
    endpoint: ENDPOINTS.lovable,
    apiKey: lovableKey,
    fellBackToLovable: requested === "gemini",
  };
}

/**
 * Visitor-facing error key for a failed AI call. Unchanged from today:
 * 429 is a rate limit on both routes; only the Lovable gateway uses 402
 * for exhausted credits. Google reports quota/billing problems as 429
 * and a bad key as 400/401/403, which stay a generic ai_error for the
 * visitor (the WhatsApp fallback) and are detailed only in the team alert.
 */
export function chatAiVisitorError(provider: ChatAiProvider, status: number): "ai_rate_limit" | "payment_required" | "ai_error" {
  if (status === 429) return "ai_rate_limit";
  if (provider === "lovable" && status === 402) return "payment_required";
  return "ai_error";
}
