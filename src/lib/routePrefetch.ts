/**
 * Top public routes: their chunks are shared by App.tsx's lazy() and by the
 * hover/focus/touch prefetch, so a prefetched page renders without waiting.
 */
export const TOP_ROUTE_IMPORTERS = {
  "/cazare": () => import("@/pages/PentruOaspeti"),
  "/imobiliare": () => import("@/pages/Imobiliare"),
  "/pentru-proprietari": () => import("@/pages/PentruProprietari"),
  "/calculator-randament": () => import("@/pages/CalculatorROI"),
  "/proprietari-timisoara": () => import("@/pages/ProprietariTimisoara"),
  "/contact": () => import("@/pages/ContactPage"),
} as const;

export type TopRoutePath = keyof typeof TOP_ROUTE_IMPORTERS;

const started = new Set<string>();

export function topRouteFor(href: string, origin: string): TopRoutePath | null {
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin) return null;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    return path in TOP_ROUTE_IMPORTERS ? (path as TopRoutePath) : null;
  } catch {
    return null;
  }
}

export function prefetchTopRoute(path: TopRoutePath): void {
  if (started.has(path)) return;
  started.add(path);
  TOP_ROUTE_IMPORTERS[path]().catch(() => started.delete(path));
}

/** Delegated listener: prefetch when a link to a top route is hovered, focused or touched. */
export function installTopRoutePrefetch(): () => void {
  if (typeof document === "undefined") return () => {};
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return () => {};
  const onIntent = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a) return;
    const path = topRouteFor(a.getAttribute("href") || "", window.location.origin);
    if (path) prefetchTopRoute(path);
  };
  const events = ["pointerover", "focusin", "touchstart"] as const;
  events.forEach((ev) => document.addEventListener(ev, onIntent, { passive: true }));
  return () => events.forEach((ev) => document.removeEventListener(ev, onIntent));
}
