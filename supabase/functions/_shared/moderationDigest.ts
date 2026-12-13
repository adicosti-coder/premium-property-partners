// Moderation digest: one summary e-mail instead of one e-mail per listing awaiting review.
import { OWNER_TEAM_EMAIL } from "./ownerNotificationContent.ts";

export const MODERATION_DIGEST_HOURS = [8, 11, 14, 17, 20];
export const MODERATION_DIGEST_SETTING = "moderation_digest_last_at";
const ADMIN_URL = "https://realtrust.ro/admin";

export type DigestRow = {
  source_platform?: string | null; price?: number | null; size?: number | null;
  zone?: string | null; phone_normalized?: string | null; contact_phone?: string | null;
};

const filled = (v: unknown) => v != null && String(v).trim() !== "";
/** Complete = price, surface, zone and phone all present. */
export const isListingComplete = (r: DigestRow) =>
  filled(r.price) && filled(r.size) && filled(r.zone) && (filled(r.phone_normalized) || filled(r.contact_phone));

/** True only at the fixed sending hours, read in Europe/Bucharest (the cron itself fires in UTC). */
export function isDigestHour(now: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hour: "2-digit", hourCycle: "h23" }).format(now));
  return MODERATION_DIGEST_HOURS.includes(hour);
}

const esc = (v: unknown) => String(v ?? "—").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
const stamp = (iso: string) => new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Returns null when nothing new entered the queue — no e-mail is sent then. */
export function moderationDigestEmail(x: { since: string; until: string; rows: DigestRow[]; queueTotal: number }) {
  if (!x.rows.length) return null;
  const complete = x.rows.filter(isListingComplete).length;
  const bySource = new Map<string, number>();
  for (const r of x.rows) {
    const key = (r.source_platform || "").trim() || "Necunoscută";
    bySource.set(key, (bySource.get(key) ?? 0) + 1);
  }
  const sources = [...bySource.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const n = x.rows.length;
  const subject = `🔎 ${n} ${n === 1 ? "anunț nou" : "anunțuri noi"} de verificat`;
  const html = `<h2>${esc(subject)}</h2><p>Intrate în coada de moderare între ${esc(stamp(x.since))} și ${esc(stamp(x.until))} (ora României).</p>`
    + `<table><tr><th align="left">Complete</th><td>${complete}</td></tr><tr><th align="left">Incomplete</th><td>${n - complete}</td></tr>`
    + `<tr><th align="left">Total în coadă acum</th><td>${x.queueTotal}</td></tr></table>`
    + `<h3>Pe surse</h3><table>${sources.map(([s, c]) => `<tr><th align="left">${esc(s)}</th><td>${c}</td></tr>`).join("")}</table>`
    + `<p><a href="${ADMIN_URL}">Deschide coada în Admin</a></p>`;
  return { to: OWNER_TEAM_EMAIL, subject, html, source: "moderation_digest", idempotencyKey: `moderation-digest-${x.since}`, total: n, complete, incomplete: n - complete, sources: Object.fromEntries(sources) };
}
