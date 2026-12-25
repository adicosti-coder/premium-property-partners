/**
 * Detects a newer published build than the one an open Admin tab runs.
 * The service worker file only changes on a manual version bump, so a
 * plain frontend publish never triggers controllerchange and the tab
 * keeps the old bundle (25.12.2026: version marker missing on phone
 * after two publishes). The served document points at the new main
 * asset; a different asset than the running one means reload.
 *
 * The reload guard is time-boxed, not permanent: on 25.12.2026 the
 * transition reload after PR #196 still landed on the previous bundle
 * (marker showed PR #195), which does not contain this watcher at all,
 * so the tab stayed behind through PR #197. If a reload lands on a
 * stale document during publish propagation, retry after the window
 * instead of giving up for the whole session.
 */
export const BUILD_RELOAD_RETRY_MS = 120_000;

export function extractMainAsset(html: string): string | null {
  const match = html.match(/src="(\/assets\/[^"]+\.js)"/);
  return match ? match[1] : null;
}

export function shouldReloadForBuild(
  currentAsset: string | null | undefined,
  servedAsset: string | null | undefined,
  alreadyReloadedFor: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!currentAsset || !servedAsset) return false;
  if (currentAsset === servedAsset) return false;
  if (!alreadyReloadedFor) return true;
  const separator = alreadyReloadedFor.lastIndexOf("@");
  const asset = separator >= 0 ? alreadyReloadedFor.slice(0, separator) : alreadyReloadedFor;
  if (asset !== servedAsset) return true;
  const reloadedAt = separator >= 0 ? Number(alreadyReloadedFor.slice(separator + 1)) : NaN;
  if (!Number.isFinite(reloadedAt)) return true;
  return now - reloadedAt >= BUILD_RELOAD_RETRY_MS;
}
