// Bounds admin-configured alert recipients to the team: addresses on the
// company domain or the e-mail of an account that holds an admin role.
export const TEAM_EMAIL_DOMAIN = "realtrust.ro";
export const DEFAULT_TEAM_RECIPIENT = "info@realtrust.ro";
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
const MAX_RECIPIENTS = 10;

export function boundTeamRecipients(
  candidates: unknown,
  adminEmails: readonly string[] = [],
): { recipients: string[]; dropped: number } {
  const admins = new Set(adminEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  const list = Array.isArray(candidates) ? candidates : [];
  const kept = new Set<string>();
  let dropped = 0;
  for (const raw of list) {
    const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    const allowed = EMAIL_RE.test(email) &&
      (email.endsWith(`@${TEAM_EMAIL_DOMAIN}`) || admins.has(email));
    if (allowed && kept.size < MAX_RECIPIENTS) kept.add(email);
    else if (!kept.has(email)) dropped++;
  }
  return { recipients: kept.size ? [...kept] : [DEFAULT_TEAM_RECIPIENT], dropped };
}

type RoleClient = {
  from: (t: string) => any;
  auth: { admin: { getUserById: (id: string) => Promise<{ data: { user: { email?: string } | null } }> } };
};

/** E-mails of accounts holding an admin role (service-role client only). */
export async function loadAdminEmails(admin: RoleClient): Promise<string[]> {
  const { data } = await admin.from("user_roles").select("user_id").in("role", ["admin", "super_admin"]).limit(50);
  const ids = [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))];
  const emails: string[] = [];
  for (const id of ids) {
    try {
      const { data: u } = await admin.auth.admin.getUserById(id);
      if (u?.user?.email) emails.push(u.user.email);
    } catch { /* an unreadable account simply is not allowed */ }
  }
  return emails;
}
