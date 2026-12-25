/**
 * Detects a newer published build than the one an open Admin tab runs.
 * The service worker file only changes on a manual version bump, so a
 * plain frontend publish never triggers controllerchange and the tab
 * keeps the old bundle (25.12.2026: version marker missing on phone
 * after two publishes). The served document points at the new main
 * asset; a different asset than the running one means reload once.
 */
export function extractMainAsset(html: string): string | null {
  const match = html.match(/src="(\/assets\/[^"]+\.js)"/);
  return match ? match[1] : null;
}

export function shouldReloadForBuild(
  currentAsset: string | null | undefined,
  servedAsset: string | null | undefined,
  alreadyReloadedFor: string | null | undefined,
): boolean {
  if (!currentAsset || !servedAsset) return false;
  if (currentAsset === servedAsset) return false;
  return alreadyReloadedFor !== servedAsset;
}
