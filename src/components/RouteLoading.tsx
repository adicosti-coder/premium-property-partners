import { useEffect, useState } from "react";

const isEnglish = () =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("lang") === "en";

/**
 * Full-page skeleton shown while a route chunk loads (per-route Suspense in
 * App.tsx). The short delay keeps fast loads and prerendered content free of
 * flicker; after it, the visitor sees the page shape instead of a white screen.
 */
export default function RouteLoading() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 250);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;

  const label = isEnglish() ? "Loading page…" : "Se încarcă pagina…";

  return (
    <div role="status" aria-live="polite" aria-busy="true" className="min-h-screen bg-background">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        <div className="h-16 border-b border-border bg-card/60" />
        <div className="container mx-auto px-4 pt-10 pb-16 space-y-8">
          <div className="space-y-3 max-w-2xl">
            <div className="h-4 w-32 rounded bg-muted" />
            <div className="h-9 w-4/5 rounded bg-muted" />
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-2/3 rounded bg-muted" />
          </div>
          <div className="h-56 md:h-80 w-full rounded-2xl bg-muted" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-3 rounded-2xl border border-border p-4">
                <div className="h-36 rounded-xl bg-muted" />
                <div className="h-4 w-3/4 rounded bg-muted" />
                <div className="h-4 w-1/2 rounded bg-muted" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
