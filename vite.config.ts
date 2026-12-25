import { execSync } from "node:child_process";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";
import { ViteImageOptimizer } from "vite-plugin-image-optimizer";
import vitePrerenderSeo from "./plugins/vite-prerender-seo";
import viteAsyncCss from "./plugins/vite-async-css";
import viteHashStaticAssets from "./plugins/vite-hash-static-assets";
import viteStampServiceWorker from "./plugins/vite-stamp-service-worker";


const normalizeEnvValue = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(/^['"]|['"]$/g, "");
};

// Hardcoded fallback values for Supabase (ensures client.ts never crashes)
const FALLBACK_SUPABASE_URL = "https://mvzssjyzbwccioqvhjpo.supabase.co";
const FALLBACK_SUPABASE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12enNzanl6YndjY2lvcXZoanBvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjQxNjIsImV4cCI6MjA4MjAwMDE2Mn0.60JJMqMaDwIz1KXi3AZNqOd0lUU9pu2kqbg3Os3qbC8";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Load env files (if any) and merge with process.env (CI/hosting)
  const fileEnv = loadEnv(mode, process.cwd(), "");
  const readEnv = (key: string) => fileEnv[key] ?? process.env[key];

  // Short commit for the visible Admin version marker: whichever build
  // environment exposes it (CI/hosting env first, then the local git HEAD).
  // Empty when neither does — the marker then shows the build minute only,
  // never an invented commit.
  const commitFromEnv = [
    "VITE_COMMIT_SHA",
    "COMMIT_SHA",
    "GITHUB_SHA",
    "VERCEL_GIT_COMMIT_SHA",
    "CF_PAGES_COMMIT_SHA",
    "SOURCE_VERSION",
  ]
    .map((key) => normalizeEnvValue(readEnv(key)))
    .find((value) => value && /^[0-9a-f]{7,40}$/i.test(value));
  let commitFromGit = "";
  if (!commitFromEnv) {
    try {
      commitFromGit = execSync("git rev-parse --short=7 HEAD", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      commitFromGit = "";
    }
  }
  const appCommit = (commitFromEnv ?? commitFromGit).slice(0, 7).toLowerCase();
  const buildMinute = new Date().toISOString().slice(0, 16).replace("T", " ");
  // Every publish must change the service worker bytes, or open Admin tabs
  // never see controllerchange and keep the previous bundle (25.12.2026).
  const swStamp = appCommit || buildMinute.replace(/[^0-9]/g, "");

  // Prefer publishable key (non-JWT) for client usage.
  const supabaseUrl = normalizeEnvValue(readEnv("VITE_SUPABASE_URL") ?? readEnv("SUPABASE_URL")) || FALLBACK_SUPABASE_URL;
  const publishableKey = normalizeEnvValue(
    readEnv("VITE_SUPABASE_PUBLISHABLE_KEY") ?? readEnv("SUPABASE_PUBLISHABLE_KEY"),
  ) || FALLBACK_SUPABASE_KEY;

  // Mapbox public token (safe to embed - starts with pk.)
  const mapboxToken = normalizeEnvValue(readEnv("VITE_MAPBOX_PUBLIC_TOKEN"));

  // Always define the env vars with fallback values to prevent "supabaseUrl is required" error
  const defineEnv: Record<string, string> = {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(supabaseUrl),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(publishableKey),
    ...(mapboxToken && { "import.meta.env.VITE_MAPBOX_PUBLIC_TOKEN": JSON.stringify(mapboxToken) }),
    // Publish identifier attached to real-visitor speed measurements (UTC build minute).
    __APP_RELEASE__: JSON.stringify(mode === "production" ? buildMinute : "dev"),
    // Short commit shown in the Admin footer, so a screenshot proves which
    // bundle the phone runs. "" when the build exposes no commit.
    __APP_COMMIT__: JSON.stringify(appCommit),
  };

  return {
    server: {
      host: "::",
      port: 8080,
      proxy: mode === "development" && process.env.LOVABLE_PREVIEW_HOST
        ? {
            "/__l5e": {
              target: `https://${process.env.LOVABLE_PREVIEW_HOST}`,
              changeOrigin: true,
            },
          }
        : undefined,
    },
    define: defineEnv,
    plugins: [
      react(),
      mcpPlugin(),
      mode === "development" && componentTagger(),
      ViteImageOptimizer({
        test: /\.(jpe?g|png|gif|tiff|webp|svg|avif)$/i,
        jpg: { quality: 55, progressive: true },
        jpeg: { quality: 55, progressive: true },
        png: { quality: 55 },
        webp: { quality: 35, effort: 6 },
        avif: { quality: 30, effort: 6 },
      }),
      // Async CSS — main stylesheet preloaded then swapped to stylesheet on load.
      // Critical above-the-fold CSS is inlined in index.html so no FOUC occurs.
      mode === "production" && viteAsyncCss(),
      mode === "production" && vitePrerenderSeo(),
      mode === "production" && viteHashStaticAssets(),
      mode === "production" && viteStampServiceWorker(swStamp),

    ].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
      dedupe: ["react", "react-dom", "react/jsx-runtime", "mapbox-gl"],
    },
    build: {
      // Selective modulepreload: the HTML preloads only the React core, and a
      // dynamic import preloads its dependencies in parallel ONLY for the top
      // public routes (no waterfall → no white screen); every other lazy chunk
      // keeps the old behaviour so the LCP bundle stays small.
      modulePreload: {
        polyfill: false,
        resolveDependencies: (filename, deps, { hostType }) => {
          if (hostType === "html") return deps.filter((d) => d.includes("vendor-react"));
          return /(PentruOaspeti|Imobiliare|PentruProprietari|CalculatorROI|ProprietariTimisoara|ContactPage)-[\w-]+\.js$/.test(filename)
            ? deps
            : [];
        },
      },
      rollupOptions: {
        output: {
          manualChunks: (id) => {
            // Keep chunking stable to avoid circular vendor dependencies and
            // stale dynamic-import failures after deploys.
            if (id.includes("node_modules")) {
              // Tight react-core matcher — avoids catching react-day-picker, react-hook-form, etc.
              if (
                /node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)
              ) {
                return "vendor-react";
              }
              if (id.includes("@tanstack/react-query")) return "vendor-query";
              if (id.includes("embla-carousel")) return "vendor-embla";
              if (id.includes("mapbox-gl")) return "vendor-mapbox";
              // Isolate framer-motion (~60KB) — only loaded by below-the-fold
              // components, must NOT be in the eager LCP bundle.
              if (id.includes("framer-motion")) return "vendor-motion";
              // Isolate lucide-react icons (~50KB tree-shaken) — same rationale.
              if (id.includes("lucide-react")) return "vendor-icons";
              // NOTE: Radix primitives are deliberately NOT grouped — a single
              // vendor-radix chunk was ~239 KiB eagerly loaded and 85% unused.
              // Per-component splitting keeps the initial payload small.

              return undefined;
            }
            // NOTE: Do NOT force a "ui-primitives" chunk. Letting Rollup split
            // src/components/ui/* per route allows tree-shaking — Hero/Header only
            // pull Button, so the eager bundle drops by ~200 KiB (LCP win).
          },
        },
      },
      // Increase chunk size warning limit given vendor splitting
      chunkSizeWarningLimit: 600,
      // Target modern browsers to reduce polyfill size
      target: 'es2020',
    },
  };
});
