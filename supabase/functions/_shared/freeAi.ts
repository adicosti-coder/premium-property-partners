// Ruta AI de text/viziune: Gemini direct gratuit când cheia există,
// gateway-ul Lovable doar ca rezervă. Politica pură: aiCostPolicy.ts.
import {
  enrichmentRewriteModel, mapAiChatModel, resolveAiChatRoute, type AiChatRoute,
} from "./aiCostPolicy.ts";

export function aiChatRoute(): AiChatRoute {
  return resolveAiChatRoute({
    GEMINI_API_KEY: Deno.env.get("GEMINI_API_KEY"),
    LOVABLE_API_KEY: Deno.env.get("LOVABLE_API_KEY"),
  });
}

/** Endpointul chat completions pe ruta gratuită (rezervă: gateway Lovable). */
export function aiChatUrl(): string {
  return aiChatRoute().endpoint;
}

/** Cheia rutei alese; undefined când niciuna nu e configurată (ca înainte). */
export function aiChatKey(): string | undefined {
  return aiChatRoute().apiKey ?? undefined;
}

/** Modelul tradus pe ruta aleasă (gratuit: modelul Gemini dovedit). */
export function aiChatModel(model: string): string {
  return mapAiChatModel(aiChatRoute().provider, model);
}

/** Modelul rescrierii enrichment: Flash-Lite gratuit, contor separat. */
export function aiEnrichmentRewriteModel(): string {
  return enrichmentRewriteModel(aiChatRoute().provider);
}

/** Baza OpenAI-compatibilă a rutei alese, pentru SDK-uri (fără /chat/completions). */
export function aiChatBaseUrl(): string {
  return aiChatUrl().replace(/\/chat\/completions$/, "");
}
