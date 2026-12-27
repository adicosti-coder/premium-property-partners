// Politica de cost AI (Adrian, 18 decembrie 2026): textul/viziunea merg pe
// Gemini direct gratuit când cheia gratuită există; gateway-ul Lovable rămâne
// doar rezervă fără cheie și pentru generarea de imagini. Fără importuri
// Deno/DB: testat din src/lib/aiCostPolicy.test.ts.

export const GEMINI_FREE_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
export const LOVABLE_GATEWAY_ENDPOINT =
  "https://ai.gateway.lovable.dev/v1/chat/completions";
/** Model dovedit pe Gemini direct gratuit (antrenament + mesaje proprietari). */
export const GEMINI_FREE_MODEL = "gemini-3.6-flash";
/**
 * Flash-Lite gratuit (același nume ca rezerva din antrenamentul Andrei):
 * contor separat per model, 500 cereri/zi față de 20/zi la 3.6-flash.
 * Doar rescrierea enrichment îl cere explicit (Adrian, 27 decembrie 2026):
 * Andrei, scorerul și clasificarea rămân pe modelul dovedit, neatinse.
 */
export const GEMINI_FREE_LITE_MODEL = "gemini-3.1-flash-lite";

export interface AiCostEnv {
  GEMINI_API_KEY?: string | null;
  LOVABLE_API_KEY?: string | null;
}

export interface AiChatRoute {
  provider: "gemini-gratuit" | "lovable-credite";
  endpoint: string;
  apiKey: string | null;
  /** Eticheta de cost arătată înainte de rulare, în română. */
  costLabel: string;
}

const clean = (v: string | null | undefined): string | null => {
  const s = (v ?? "").trim();
  return s ? s : null;
};

export function resolveAiChatRoute(env: AiCostEnv): AiChatRoute {
  const geminiKey = clean(env.GEMINI_API_KEY);
  if (geminiKey) {
    return {
      provider: "gemini-gratuit",
      endpoint: GEMINI_FREE_ENDPOINT,
      apiKey: geminiKey,
      costLabel: "0 € — Gemini direct, nivel gratuit",
    };
  }
  return {
    provider: "lovable-credite",
    endpoint: LOVABLE_GATEWAY_ENDPOINT,
    apiKey: clean(env.LOVABLE_API_KEY),
    costLabel: "credite Lovable — cheia Gemini gratuită lipsește",
  };
}

/**
 * Orice model de text/viziune cerut de codul vechi (google/*, openai/*,
 * z-ai/* prin OpenRouter) se traduce pe ruta gratuită la modelul dovedit;
 * pe rezerva Lovable numele rămâne neschimbat. Modelele de imagine nu trec
 * pe aici: generarea de imagini rămâne pe gateway, cu cost vizibil.
 */
export function mapAiChatModel(provider: AiChatRoute["provider"], model: string): string {
  if (provider !== "gemini-gratuit") return model;
  if (/image/i.test(model)) return model;
  return GEMINI_FREE_MODEL;
}

/**
 * Modelul rescrierii enrichment (titlu/descriere previzualizare): Flash-Lite
 * gratuit, ca să nu consume cele 20 cereri/zi împărțite cu Andrei/scorerul
 * (27 decembrie 2026: 29 failed pe cotă, 0 rescrieri în ziua aceea).
 * Rută îngustă, doar pentru enrichment: mapAiChatModel rămâne neschimbat,
 * deci celelalte rute (inclusiv cele care cer flash-lite) nu se mișcă.
 * Pe rezerva Lovable numele cerut rămâne cel din MODELS.cheap.
 */
export function enrichmentRewriteModel(provider: AiChatRoute["provider"]): string {
  return provider === "gemini-gratuit"
    ? GEMINI_FREE_LITE_MODEL
    : "google/gemini-3.1-flash-lite";
}

/** Plafoane pe rulare pentru buclele AI din Admin/cron. */
export const AI_LOOP_CAPS = {
  /** Elemente regenerate într-o rulare de cache (advisor + captions separat). */
  bulkCachePerRun: 20,
  /** Articole traduse într-o rulare. */
  translateArticlesPerRun: 10,
  /** Pagini completate SEO într-o rulare. */
  seoAutoFillPerRun: 10,
} as const;

/** Taie o listă la plafonul rulării și spune cât a rămas pentru rularea următoare. */
export function capAiLoop<T>(items: readonly T[], cap: number): { batch: T[]; remaining: number } {
  const safeCap = Math.max(0, Math.floor(cap));
  return { batch: items.slice(0, safeCap), remaining: Math.max(0, items.length - safeCap) };
}

/**
 * Randamentul care intră în prompturi: niciodată ROI-ul brut stocat (până la
 * 19,7%). Peste plafonul aprobat se spune doar „până la 9,4% net estimat";
 * la sau sub plafon valoarea exactă, cu virgulă zecimală.
 */
export function promptYieldLabel(rawRoi: unknown): string | null {
  const n = typeof rawRoi === "number"
    ? rawRoi
    : Number.parseFloat(String(rawRoi ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n > 9.4) return "până la 9,4% net estimat";
  return `${n.toFixed(1).replace(".", ",")}% net estimat`;
}
