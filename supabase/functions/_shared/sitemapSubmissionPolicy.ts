export const APPROVED_SITEMAPS = [
  "https://realtrust.ro/sitemap.xml",
  "https://realtrust.ro/sitemap-static.xml",
  "https://mvzssjyzbwccioqvhjpo.supabase.co/functions/v1/generate-sitemap",
  "https://mvzssjyzbwccioqvhjpo.supabase.co/functions/v1/generate-blog-sitemap",
] as const;

export function approvedSitemapSelection(input: unknown): string[] {
  if (input === undefined || (Array.isArray(input) && input.length === 0)) {
    return [...APPROVED_SITEMAPS];
  }
  if (!Array.isArray(input) || input.length > APPROVED_SITEMAPS.length ||
    input.some((url) => typeof url !== "string" || !APPROVED_SITEMAPS.some((allowed) => allowed === url))) {
    throw new Error("invalid_sitemap_selection");
  }
  return [...new Set(input as string[])];
}