// Listing portals the admin importer may read. The address typed by an admin is
// fetched by the server and may be sent to the paid rendering service, so the
// destination is limited to this list (subdomains included). Add a portal here
// to allow importing from it.
export const APPROVED_LISTING_IMPORT_HOSTS = [
  "olx.ro",
  "storia.ro",
  "imobiliare.ro",
  "publi24.ro",
  "anuntul.ro",
  "romimo.ro",
  "realoria.com",
  "booking.com",
  "airbnb.com",
  "airbnb.ro",
  "realtrust.ro",
] as const;

export function isApprovedListingImportUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    return APPROVED_LISTING_IMPORT_HOSTS.some((a) => h === a || h.endsWith(`.${a}`));
  } catch {
    return false;
  }
}
