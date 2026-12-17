// Push text comes only from the stored, publicly visible property — never from the request.
export interface PublishedProperty {
  name: string | null;
  location: string | null;
  slug: string | null;
  is_active: boolean | null;
  needs_review?: boolean | null;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,159}$/;

export function normalizePropertySlug(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const slug = value.trim().toLowerCase();
  return SLUG_RE.test(slug) ? slug : null;
}

export function buildPropertyPushPayload(property: PublishedProperty | null | undefined): PushPayload | null {
  if (!property || property.is_active !== true || property.needs_review === true) return null;
  const name = (property.name ?? "").trim();
  const location = (property.location ?? "").trim();
  const slug = normalizePropertySlug(property.slug);
  if (!name || !location || !slug) return null;
  return {
    title: `Proprietate nouă în ${location.slice(0, 80)}!`,
    body: name.slice(0, 160),
    url: `/proprietate/${slug}`,
    tag: `property-${slug}`,
  };
}
