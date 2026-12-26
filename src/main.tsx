import { startTransition } from "react";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import "./index.css";
import {
  isPreviewServiceWorkerDisabledHost,
  resetPreviewServiceWorkers,
} from "@/utils/serviceWorkerEnvironment";

const mountApp = () => {
  // A build reload lands with a cache-busting parameter; strip it
  // before anything reads the URL.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("build-reload")) {
      url.searchParams.delete("build-reload");
      window.history.replaceState(null, "", url.toString());
    }
  } catch {
    // Non-browser or malformed URL: nothing to strip.
  }

  // Admin tabs stay open across publishes, so the service worker and
  // its build watcher must start at load, not after the first touch:
  // a tab opened straight into /admin and only looked at never got
  // either, and stayed on the previous bundle (26.12.2026: old Admin
  // table on the phone although the domain served the new build).
  // If the lazy chunk itself is gone after a publish, that proves
  // the document is stale — reload once through a cache-busting
  // URL, with a time-boxed guard, instead of failing silently.
  if (window.location.pathname.startsWith("/admin")) {
    import("./hooks/usePWA")
      .then(m => m.registerServiceWorker())
      .catch(async () => {
        try {
          const { shouldReloadAfterChunkFailure } = await import("./lib/buildUpdate");
          const key = "admin-pwa-chunk-reloaded-at";
          let already: string | null = null;
          try {
            already = window.sessionStorage.getItem(key);
          } catch {
            already = null;
          }
          if (!shouldReloadAfterChunkFailure(already)) return;
          try {
            window.sessionStorage.setItem(key, String(Date.now()));
          } catch {
            // Reload anyway; success lands on the new document.
          }
          const url = new URL(window.location.href);
          url.searchParams.set("build-reload", `chunk-${Date.now()}`);
          window.location.replace(url.toString());
        } catch {
          // Even the guard chunk is gone: one plain reload attempt.
          window.location.reload();
        }
      });
  }

  // Defer ALL non-critical scripts to first user interaction (scroll/click/touch)
  // This frees the main thread entirely for the initial render & LCP.
  const loadNonCritical = () => {
    // Sentry
    import("./lib/sentry").then(m => m.initSentry()).catch(() => {});
    // PWA service worker (Admin already started it at load above;
    // registerServiceWorker is idempotent for the same script/scope)
    if (!window.location.pathname.startsWith("/admin")) {
      import("./hooks/usePWA").then(m => m.registerServiceWorker()).catch(() => {});
    }
    // Core Web Vitals RUM (LCP/CLS/INP/FCP/TTFB → GA4 + webhook)
    import("./lib/webVitals").then(m => m.initWebVitals()).catch(() => {});

    // Clean up all listeners after first trigger
    events.forEach(e => document.removeEventListener(e, loadNonCritical));
  };

  const events = ["scroll", "click", "touchstart", "keydown"] as const;

  // Only load these after real user intent; idle fallback was polluting Lighthouse runs.
  events.forEach(e => document.addEventListener(e, loadNonCritical, { once: true, passive: true }));

  // The prerendered SEO block exists only for crawlers that don't run JS.
  // Once React takes over, the real page renders its own heading, so remove it
  // to avoid a second H1 in the live DOM.
  document.getElementById("seo-prerender")?.remove();

  // Static LCP shell lives OUTSIDE #root (absolute overlay). Remove it only
  // after the React hero image has painted, so the LCP candidate stays the
  // early-painted shell <img> instead of a late React re-render (~1.3s win).
  const removeShell = () => document.getElementById("app-shell-placeholder")?.remove();
  const isHome = window.location.pathname === "/" || window.location.pathname === "/index" || window.location.pathname === "";
  const removeShellAfterHeroPaint = (attempts = 0) => {
    // The shell mirrors the homepage hero only; never let it cover other pages.
    if (!isHome) { removeShell(); return; }
    const heroImg = document.querySelector<HTMLImageElement>(
      '#root picture img, #root img[fetchpriority="high"]',
    );
    if (heroImg && heroImg.complete && heroImg.naturalWidth > 0) {
      // Two frames: let the React hero actually paint before dropping the shell.
      requestAnimationFrame(() => requestAnimationFrame(removeShell));
    } else if (attempts < 100) {
      setTimeout(() => removeShellAfterHeroPaint(attempts + 1), 100);
    } else {
      removeShell(); // safety net — never leave the overlay stuck on screen
    }
  };

  // Per-route static heading shell (listings/contact) — painted from HTML for an
  // early FCP/LCP; dropped as soon as React renders the page's own H1, on first
  // user tap, or after 3s at most so it can never cover the page.
  const removeRouteShell = () => document.getElementById("route-shell")?.remove();
  document.addEventListener("pointerdown", removeRouteShell, { once: true, passive: true });
  const removeRouteShellWhenReady = (attempts = 0) => {
    if (!document.getElementById("route-shell")) return;
    if (document.querySelector("#root h1") || attempts >= 30) {
      requestAnimationFrame(() => requestAnimationFrame(removeRouteShell));
    } else {
      setTimeout(() => removeRouteShellWhenReady(attempts + 1), 100);
    }
  };

  const rootEl = document.getElementById("root");
  if (rootEl) {
    try {
      const root = createRoot(rootEl);

      const renderApp = () => {
        root.render(
          <HelmetProvider>
            <App />
          </HelmetProvider>
        );
        removeShellAfterHeroPaint();
        removeRouteShellWhenReady();
      };

      if (rootEl.children.length > 0) {
        startTransition(renderApp);
      } else {
        renderApp();
      }
    } catch (e: unknown) {
      removeShell();
      const msg = e instanceof Error ? e.message : String(e);
      rootEl.innerHTML = '<div style="padding:2rem;color:red;font:16px monospace;"><h2>React mount error</h2><pre>' + msg + '</pre></div>';
      console.error('[main.tsx] React mount failed:', e);
    }
  }
};

// Build/prerender safety: publishing can execute parts of the bundle in a non-browser environment.
if (typeof document !== "undefined") {
  const bootstrap = async () => {
    if (isPreviewServiceWorkerDisabledHost()) {
      try {
        const reloadKey = "__rt_preview_sw_reset__";
        const didReset = await resetPreviewServiceWorkers();

        if (didReset && typeof sessionStorage !== "undefined" && !sessionStorage.getItem(reloadKey)) {
          sessionStorage.setItem(reloadKey, "1");
          window.location.replace(window.location.href);
          return;
        }

        if (typeof sessionStorage !== "undefined") {
          sessionStorage.removeItem(reloadKey);
        }
      } catch {
        // Ignore preview SW cleanup failures and continue mounting the app
      }
    }

    mountApp();
  };

  void bootstrap();
}
