import { supabase } from "@/lib/supabaseClient";
import { markProspectAgency } from "@/lib/prospectDecision";

export interface MarkAsAgencyInput {
  /** ID of the prospect/lead row (optional, used to update the source row) */
  id?: string | null;
  /** Where the row lives. Defaults to "prospect_listings". */
  source?: "prospect_listings" | "scraper_leads_archive_2026" | "voice_calls" | null;
  /** Normalized phone (E.164) — preferred for blocklist matching */
  phone?: string | null;
  /** Raw phone — used as fallback if `phone` (normalized) not provided */
  rawPhone?: string | null;
  /** Anything that looks like a URL — domain will be extracted */
  url?: string | null;
  /** Optional short label included in blocklist `notes` for traceability */
  contextLabel?: string | null;
}

export interface MarkAsAgencyResult {
  ok: boolean;
  blockedPhone?: string | null;
  blockedDomain?: string | null;
  message: string;
  error?: string;
  /** Anunțuri cu același număr marcate odată cu acesta (calea RPC auditată). */
  siblingsMarked?: number;
  /** True când marcajul se poate anula exact prin RPC-ul de undo din Triere. */
  undoable?: boolean;
}

export function extractAgencyDomain(url?: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return (
      url
        .replace(/^https?:\/\//i, "")
        .split("/")[0]
        ?.replace(/^www\./i, "")
        .toLowerCase() || null
    );
  }
}

const AGGREGATOR_DOMAINS = new Set([
  "olx.ro",
  "storia.ro",
  "imobiliare.ro",
  "facebook.com",
  "m.facebook.com",
  "ro-ro.facebook.com",
  "publi24.ro",
  "romimo.ro",
  "compariimobiliare.ro",
]);

function getBlockableDomain(url?: string | null): string | null {
  const domain = extractAgencyDomain(url);
  if (!domain || AGGREGATOR_DOMAINS.has(domain)) return null;
  return domain;
}

function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d+]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("+")) return cleaned;
  if (cleaned.startsWith("0040")) return "+" + cleaned.slice(2);
  if (cleaned.startsWith("40")) return "+" + cleaned;
  if (cleaned.startsWith("0")) return "+4" + cleaned;
  return cleaned;
}

/**
 * Mark a contact / listing as an agency:
 *  - flips the source row to `agentie` / expired/inactive
 *  - mirrors the change across prospect_listings + scraper_leads_archive_2026 by phone & URL
 *  - inserts phone + domain into `agency_blocklist` (skipping duplicates)
 */
export async function markAsAgency(input: MarkAsAgencyInput): Promise<MarkAsAgencyResult> {
  const phone = input.phone || normalizePhone(input.rawPhone);
  const domain = getBlockableDomain(input.url);
  const url = input.url || null;
  const reason = "manual_mark_agency";
  const nowIso = new Date().toISOString();
  const notes = `Marcat manual · ${(input.contextLabel || "").slice(0, 100)}`.trim();

  if (!input.id && !phone && !domain && !url) {
    return { ok: false, message: "Lipsește ID-ul, numărul de telefon sau URL-ul pentru arhivare.", error: "missing_identifiers" };
  }

  const source = input.source || "prospect_listings";

  // Calea unică de decizie (18 decembrie 2026): un anunț din prospect_listings
  // se marchează ca agenție DOAR prin RPC-ul auditat din Triere — propagare pe
  // același număr, anularea trimiterilor programate, blocklist și undo exact.
  // Calea veche, cu scrieri directe, rămâne doar pentru arhiva scraper,
  // apelurile vocale și marcajele fără anunț (doar număr/domeniu).
  if (input.id && source === "prospect_listings") {
    try {
      const r = await markProspectAgency(input.id);
      const siblings = Number(r.siblings_marked ?? 0);
      return {
        ok: true,
        blockedPhone: phone,
        blockedDomain: domain,
        siblingsMarked: siblings,
        undoable: true,
        message: siblings > 0
          ? `🏢 Marcat ca agenție, plus încă ${siblings} ${siblings === 1 ? "anunț" : "anunțuri"} cu același număr.`
          : "🏢 Marcat ca agenție — nu primește mesaje.",
      };
    } catch (e) {
      const message = (e as Error)?.message || "Eroare la marcarea ca agenție.";
      return { ok: false, message: `Eroare marcare agenție: ${message}`, error: message };
    }
  }

  // 1. Persist removal first. Blocklist is best-effort; the visible row must never survive a duplicate/permission error.
  if (input.id) {
    if (source === "scraper_leads_archive_2026") {
      const { error: sourceErr } = await supabase
        .from("scraper_leads_archive_2026" as any)
        .update({ prospect_category: "agentie", status: "archived" } as any)
        .eq("id", input.id);
      if (sourceErr) return { ok: false, message: `Eroare arhivare lead: ${sourceErr.message}`, error: sourceErr.message };
    }
  }

  // 2. Oglindirea atinge doar arhiva scraper. Anunțurile din prospect_listings
  // nu se mai scriu direct de aici: fără id de anunț, numărul intră în
  // blocklist (pasul 3) și clasificarea din bază le blochează; cu id, calea
  // e RPC-ul auditat de mai sus.
  if (url) {
    await Promise.allSettled([
      supabase
        .from("scraper_leads_archive_2026" as any)
        .update({ prospect_category: "agentie", status: "archived" } as any)
        .eq("url", url),
    ]);
  }

  // 3. Check existing blocklist to avoid duplicates.
  const orParts: string[] = [];
  if (phone) orParts.push(`phone_normalized.eq.${phone}`);
  if (domain) orParts.push(`domain.eq.${domain}`);
  const { data: existing } = orParts.length > 0
    ? await supabase.from("agency_blocklist").select("phone_normalized, domain").or(orParts.join(","))
    : { data: [] as any[] };

  const phoneExists = !!existing?.some((e: any) => phone && e.phone_normalized === phone);
  const domainExists = !!existing?.some((e: any) => domain && e.domain === domain);

  const rows: any[] = [];
  if (phone && !phoneExists) rows.push({ phone_normalized: phone, reason, notes });
  if (domain && !domainExists) rows.push({ domain, reason, notes });

  if (rows.length > 0) {
    const { error: blErr } = await supabase.from("agency_blocklist").insert(rows);
    if (blErr) console.warn("[markAsAgency] blocklist insert failed after archive:", blErr.message);
  }

  // 4. Audit log entry — best-effort, never block the destructive flow.
  try {
    await supabase.from("admin_audit_log").insert({
      action: "prospect_marked_agency",
      entity_type: "prospect_listing",
      entity_id: input.id ?? null,
      severity: "warning",
      details: {
        phone,
        domain,
        url,
        source,
        context: input.contextLabel ?? null,
        blocklist_added: rows.length > 0,
        marked_at: nowIso,
      },
    } as any);
  } catch (e) {
    console.warn("[markAsAgency] audit log failed:", (e as Error).message);
  }

  const added = rows.map((r) => r.phone_normalized || r.domain).filter(Boolean).join(" · ");
  if (rows.length === 0) {
    return {
      ok: true,
      blockedPhone: phone,
      blockedDomain: domain,
      message: `🏢 Deja în blocklist (${[phone, domain].filter(Boolean).join(" · ")}). Lead arhivat.`,
    };
  }
  return {
    ok: true,
    blockedPhone: phone,
    blockedDomain: domain,
    message: `🏢 Marcat ca agenție: ${added}. Adăugat în blocklist.`,
  };
}
