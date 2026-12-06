// Server-chosen competitor hosts the SEO snapshot may fetch; callers cannot pick other destinations.
export const APPROVED_COMPETITOR_HOSTS = [
  "openhouse-imobiliare.ro",
  "apostuestate.ro",
  "hitchmosher.ro",
] as const;

export function isApprovedCompetitorUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    return (APPROVED_COMPETITOR_HOSTS as readonly string[]).includes(h);
  } catch {
    return false;
  }
}
