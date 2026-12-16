// Pure helpers for SEO alert quality: cause breakdown, snapshot freshness and
// stable alert identity. Shared by seo-alert-monitor and the admin panel.

export type IndexingCause =
  | "soft_404" | "noindex" | "crawled_not_indexed" | "discovered_not_indexed"
  | "blocked_robots" | "redirect" | "server_error" | "other";

export const INDEXING_CAUSE_LABELS: Record<IndexingCause, string> = {
  soft_404: "Soft 404",
  noindex: "Excluse prin noindex",
  crawled_not_indexed: "Crawlate, neindexate",
  discovered_not_indexed: "Descoperite, necrawlate",
  blocked_robots: "Blocate în robots.txt",
  redirect: "Redirect neverificat sau defect",
  server_error: "Eroare server (5xx)",
  other: "Alte cauze",
};

export function indexingCause(coverageState: string | null | undefined): IndexingCause {
  const s = (coverageState ?? "").toLowerCase();
  if (s.includes("soft 404")) return "soft_404";
  if (s.includes("noindex")) return "noindex";
  if (s.includes("crawled") && s.includes("not indexed")) return "crawled_not_indexed";
  if (s.includes("discovered")) return "discovered_not_indexed";
  if (s.includes("blocked by robots")) return "blocked_robots";
  if (s.includes("redirect")) return "redirect";
  if (s.includes("server error")) return "server_error";
  return "other";
}

export interface CauseCount { cause: IndexingCause; label: string; count: number }

export function indexingBreakdown(
  issues: Array<{ coverageState?: string | null }> | null | undefined,
): CauseCount[] {
  const counts = new Map<IndexingCause, number>();
  for (const i of issues ?? []) {
    const c = indexingCause(i.coverageState);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([cause, count]) => ({ cause, label: INDEXING_CAUSE_LABELS[cause], count }))
    .sort((a, b) => b.count - a.count || a.cause.localeCompare(b.cause));
}

/** Stable identity: same causes+counts = same alert, even from a new snapshot. */
export function indexingAlertKey(breakdown: CauseCount[]): string {
  return `indexing:${breakdown.map((b) => `${b.cause}=${b.count}`).join(",") || "none"}`;
}

export const SNAPSHOT_STALE_HOURS = 48;

export function snapshotAgeHours(at: string | null | undefined, now = Date.now()): number | null {
  if (!at) return null;
  const t = Date.parse(at);
  return Number.isFinite(t) ? Math.max(0, (now - t) / 3600000) : null;
}

export function isSnapshotStale(at: string | null | undefined, now = Date.now()): boolean {
  const age = snapshotAgeHours(at, now);
  return age === null || age > SNAPSHOT_STALE_HOURS;
}
