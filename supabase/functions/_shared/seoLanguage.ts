/**
 * Sitemap language rules for edge functions. Mirrors src/lib/seoLanguagePolicy.ts
 * (the site/prerender source of truth); seoLanguageParity.test.ts keeps both equal.
 *
 * - Only pages with a real English translation (English title + body) declare
 *   an `en` alternate. The `?lang=en` URL is NOT listed as its own <loc>:
 *   Search Console (28 Dec 2026) kept 33 such URLs in "Discovered – not
 *   indexed", diluting crawl of the Romanian commercial pages; Google still
 *   discovers the English version from the hreflang alternate.
 * - Every listed URL declares ro + (en) + x-default (= ro) alternates,
 *   including itself, so the cluster is reciprocal.
 */
export const SEO_SITE_ORIGIN = "https://realtrust.ro";

/** Static pages fully translated into English (same list as the site policy). */
export const TRANSLATED_STATIC_PATHS: readonly string[] = ["/cazare"];

export function isTranslatedStaticPath(path: string): boolean {
  return TRANSLATED_STATIC_PATHS.includes(path);
}

export function hasEnglishTranslation(fields: { title_en?: string | null; content_en?: string | null } | null | undefined): boolean {
  return Boolean(fields?.title_en?.trim() && fields?.content_en?.trim());
}

export function sitemapAlternateLinks(path: string, englishAvailable: boolean): string {
  const ro = `${SEO_SITE_ORIGIN}${path}`;
  const lines = [`    <xhtml:link rel="alternate" hreflang="ro" href="${ro}"/>`];
  if (englishAvailable) lines.push(`    <xhtml:link rel="alternate" hreflang="en" href="${ro}?lang=en"/>`);
  lines.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${ro}"/>`);
  return lines.join("\n");
}

/** One <url> block for the Romanian page; `?lang=en` stays an alternate only. */
export function sitemapLanguageBlocks(
  path: string,
  englishAvailable: boolean,
  extra: { lastmod?: string | null; changefreq?: string; priority?: string; image?: string } = {},
): string {
  const alternates = sitemapAlternateLinks(path, englishAvailable);
  const meta = [
    extra.lastmod ? `    <lastmod>${extra.lastmod}</lastmod>` : "",
    extra.changefreq ? `    <changefreq>${extra.changefreq}</changefreq>` : "",
    extra.priority ? `    <priority>${extra.priority}</priority>` : "",
  ].filter(Boolean).join("\n");
  const block = (loc: string, image = "") =>
    `  <url>\n    <loc>${loc}</loc>\n${meta ? `${meta}\n` : ""}${alternates}${image}\n  </url>\n`;
  const ro = `${SEO_SITE_ORIGIN}${path}`;
  return block(ro, extra.image ?? "");
}
