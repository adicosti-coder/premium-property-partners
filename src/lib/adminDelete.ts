import { toast } from "sonner";
import { supabase } from "@/lib/supabaseClient";

// Ștergeri Admin reversibile, cu undo și audit (Adrian, 2026-12-19).
//
// Regula unică pentru orice ștergere din Admin:
// 1. Snapshot-ul rândurilor se citește ÎNAINTE de ștergere.
// 2. Auditul în `admin_audit_log` se scrie ÎNAINTE de ștergere; dacă auditul
//    eșuează, ștergerea NU are loc — nicio ștergere definitivă neauditată.
// 3. După ștergere apare toast-ul cu „Anulează” (undo reinseră snapshot-ul și
//    scrie propriul rând de audit). Snapshot-ul rândurilor nesensibile rămâne
//    și în detaliile auditului, deci recuperarea e posibilă și după toast.
// 4. Tabelele sensibile (coduri de proprietar, lead-uri, abonați, DNC,
//    detalii de contact) NU își lasă snapshot-ul în audit — undo-ul trăiește
//    doar în memorie, pe durata toast-ului, ca auditul să nu devină o copie
//    permanentă a datelor personale / a codurilor de acces.
// 5. Excepțiile numite explicit: ștergerea GDPR (snapshot: "none", fără undo)
//    și golirea cache-ului regenerabil (snapshot: "none", doar numărul).
// 6. Fișierele din storage nu se șterg: se mută în `__admin_trash__/…`
//    (adminStorageRemove), cu audit înainte de mutare și undo prin mutare
//    înapoi. Nimic nu golește coșul automat.
//
// Limita onestă: undo-ul reinseră rândurile șterse direct. Rândurile copil
// șterse în cascadă de baza de date (ex. imaginile unei proprietăți șterse)
// nu sunt în snapshot; auditul păstrează rândul părinte, nu copiii.

export const ADMIN_DELETE_UNDO_EVENT = "admin-delete-undo";
export const ADMIN_TRASH_PREFIX = "__admin_trash__";

export const SENSITIVE_SNAPSHOT_TABLES = new Set([
  "owner_codes",
  "leads",
  "newsletter_subscribers",
  "wa_dnc_list",
  "voice_caller_profiles",
  "property_contact_details",
  "referrals",
]);

export interface AdminDeleteOptions {
  /** Eticheta în română arătată în toast și audit. */
  label?: string;
  /** Fără toast de undo (curățări interne / pași de undo ai altor acțiuni). */
  silent?: boolean;
  /** "none" doar pentru GDPR și cache regenerabil, cu motiv scris. */
  snapshot?: "full" | "none";
  snapshotReason?: string;
}

type FilterOp = "eq" | "neq" | "in" | "ilike" | "like" | "gte" | "gt" | "lte" | "lt" | "is" | "or";
interface Filter { op: FilterOp; column?: string; value: unknown }

export interface AdminDeleteResult {
  data: Record<string, unknown>[] | null;
  error: { message: string } | null;
  snapshot: Record<string, unknown>[];
  undo: (() => Promise<boolean>) | null;
}

export function shouldOfferUndo(count: number, options: AdminDeleteOptions = {}): boolean {
  return count > 0 && !options.silent && options.snapshot !== "none";
}

export function snapshotInAudit(table: string, options: AdminDeleteOptions = {}): boolean {
  return options.snapshot !== "none" && !SENSITIVE_SNAPSHOT_TABLES.has(table);
}

function applyFilters(query: any, filters: Filter[]): any {
  let q = query;
  for (const f of filters) {
    q = f.op === "or" ? q.or(f.value as string) : q[f.op](f.column, f.value);
  }
  return q;
}

async function actorId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

async function writeAudit(entry: {
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
}): Promise<{ message: string } | null> {
  const { error } = await (supabase as any).from("admin_audit_log").insert({
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    actor_user_id: await actorId(),
    actor_label: "admin",
    severity: "warning",
    details: entry.details,
  });
  return error ? { message: error.message } : null;
}

class AdminDeleteBuilder implements PromiseLike<AdminDeleteResult> {
  private filters: Filter[] = [];
  private executed: Promise<AdminDeleteResult> | null = null;

  constructor(private table: string, private options: AdminDeleteOptions = {}) {}

  eq(column: string, value: unknown) { this.filters.push({ op: "eq", column, value }); return this; }
  neq(column: string, value: unknown) { this.filters.push({ op: "neq", column, value }); return this; }
  in(column: string, value: unknown[]) { this.filters.push({ op: "in", column, value }); return this; }
  ilike(column: string, value: string) { this.filters.push({ op: "ilike", column, value }); return this; }
  like(column: string, value: string) { this.filters.push({ op: "like", column, value }); return this; }
  gte(column: string, value: unknown) { this.filters.push({ op: "gte", column, value }); return this; }
  gt(column: string, value: unknown) { this.filters.push({ op: "gt", column, value }); return this; }
  lte(column: string, value: unknown) { this.filters.push({ op: "lte", column, value }); return this; }
  lt(column: string, value: unknown) { this.filters.push({ op: "lt", column, value }); return this; }
  is(column: string, value: unknown) { this.filters.push({ op: "is", column, value }); return this; }
  or(value: string) { this.filters.push({ op: "or", value }); return this; }

  then<TResult1 = AdminDeleteResult, TResult2 = never>(
    onfulfilled?: ((value: AdminDeleteResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    if (!this.executed) this.executed = this.execute();
    return this.executed.then(onfulfilled, onrejected);
  }

  private async execute(): Promise<AdminDeleteResult> {
    const { table, options } = this;
    const label = options.label ?? table;
    const db = supabase as any;

    // 1) Snapshot (sau doar numărul, pentru excepțiile numite).
    let snapshot: Record<string, unknown>[] = [];
    let count = 0;
    if (options.snapshot === "none") {
      const { count: c, error } = await applyFilters(
        db.from(table).select("*", { count: "exact", head: true }), this.filters,
      );
      if (error) return { data: null, error, snapshot, undo: null };
      count = c ?? 0;
    } else {
      const { data, error } = await applyFilters(db.from(table).select("*"), this.filters);
      if (error) return { data: null, error, snapshot, undo: null };
      snapshot = (data ?? []) as Record<string, unknown>[];
      count = snapshot.length;
    }

    // 2) Audit ÎNAINTE de ștergere. Fără audit, fără ștergere.
    const singleId = count === 1 && snapshot[0]?.id != null ? String(snapshot[0].id) : null;
    const auditError = await writeAudit({
      action: "admin_delete",
      entityType: table,
      entityId: singleId,
      details: {
        label,
        count,
        filters: this.filters.map((f) => ({ op: f.op, column: f.column ?? null, value: f.value })),
        snapshot: snapshotInAudit(table, options) ? snapshot : null,
        snapshot_omitted_reason: snapshotInAudit(table, options)
          ? null
          : (options.snapshotReason ?? "tabel sensibil: snapshot doar în memorie, pentru undo"),
        rollback: "reinserarea snapshot-ului (undo din toast sau din detaliile auditului)",
      },
    });
    if (auditError) {
      return {
        data: null,
        error: { message: `Ștergerea a fost oprită: auditul nu s-a putut scrie (${auditError.message}).` },
        snapshot,
        undo: null,
      };
    }

    // 3) Ștergerea propriu-zisă, cu rândurile întoarse pentru verificare.
    const { data: deleted, error: deleteError } = await applyFilters(
      db.from(table).delete(), this.filters,
    ).select();
    if (deleteError) return { data: null, error: deleteError, snapshot, undo: null };
    const deletedRows = (deleted ?? []) as Record<string, unknown>[];
    if (deletedRows.length !== count) {
      void writeAudit({
        action: "admin_delete_count_mismatch",
        entityType: table,
        entityId: singleId,
        details: { label, expected: count, deleted: deletedRows.length },
      });
      return {
        data: deletedRows,
        error: { message: `Ștergere parțială în ${table}: ${deletedRows.length} din ${count} rânduri. Snapshot-ul e în audit.` },
        snapshot,
        undo: null,
      };
    }

    // 4) Undo: reinserarea snapshot-ului + audit propriu.
    const undo = shouldOfferUndo(count, options)
      ? async (): Promise<boolean> => {
          const { error } = await db.from(table).insert(snapshot);
          if (error) {
            toast.error(`Nu am putut anula ștergerea din ${label}: ${error.message}`);
            return false;
          }
          void writeAudit({
            action: "admin_delete_undo",
            entityType: table,
            entityId: singleId,
            details: { label, count },
          });
          window.dispatchEvent(new CustomEvent(ADMIN_DELETE_UNDO_EVENT, { detail: { table } }));
          toast.success("Ștergerea a fost anulată. Reîmprospătează lista dacă nu apare încă.");
          return true;
        }
      : null;

    if (undo) {
      toast(`Șters din ${label} (${count}). Poți anula.`, {
        duration: 15_000,
        action: { label: "Anulează", onClick: () => { void undo(); } },
      });
    }

    return { data: deletedRows, error: null, snapshot, undo };
  }
}

/** Înlocuiește `supabase.from(table).delete()` în Admin. */
export function adminDelete(table: string, options: AdminDeleteOptions = {}): AdminDeleteBuilder {
  return new AdminDeleteBuilder(table, options);
}

export function trashPathFor(path: string, stamp: string): string {
  return `${ADMIN_TRASH_PREFIX}/${stamp}/${path}`;
}

/**
 * Înlocuiește `supabase.storage.from(bucket).remove(paths)` în Admin:
 * fișierele se mută în coșul reversibil, cu audit înainte de mutare.
 */
export async function adminStorageRemove(
  bucket: string,
  paths: string[],
  options: AdminDeleteOptions = {},
): Promise<{ error: { message: string } | null; undo: (() => Promise<boolean>) | null }> {
  const label = options.label ?? bucket;
  const clean = paths.filter(Boolean);
  if (clean.length === 0) return { error: null, undo: null };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const trashPaths = clean.map((p) => trashPathFor(p, stamp));

  const auditError = await writeAudit({
    action: "admin_storage_delete",
    entityType: `storage:${bucket}`,
    entityId: clean.length === 1 ? clean[0] : null,
    details: { label, paths: clean, trash_paths: trashPaths, rollback: "mutarea fișierelor înapoi din coș" },
  });
  if (auditError) {
    return {
      error: { message: `Ștergerea a fost oprită: auditul nu s-a putut scrie (${auditError.message}).` },
      undo: null,
    };
  }

  const moved: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const { error } = await supabase.storage.from(bucket).move(clean[i], trashPaths[i]);
    if (error) {
      // Revenire parțială: ce s-a mutat se mută înapoi, nimic nu rămâne pierdut.
      for (const j of moved) {
        await supabase.storage.from(bucket).move(trashPaths[j], clean[j]);
      }
      return { error: { message: error.message }, undo: null };
    }
    moved.push(i);
  }

  const undo = options.silent
    ? null
    : async (): Promise<boolean> => {
        for (let i = 0; i < clean.length; i++) {
          const { error } = await supabase.storage.from(bucket).move(trashPaths[i], clean[i]);
          if (error) {
            toast.error(`Nu am putut restaura fișierul: ${error.message}`);
            return false;
          }
        }
        void writeAudit({
          action: "admin_storage_delete_undo",
          entityType: `storage:${bucket}`,
          entityId: clean.length === 1 ? clean[0] : null,
          details: { label, paths: clean },
        });
        window.dispatchEvent(new CustomEvent(ADMIN_DELETE_UNDO_EVENT, { detail: { table: `storage:${bucket}` } }));
        toast.success("Fișierul a fost restaurat. Reîmprospătează lista dacă nu apare încă.");
        return true;
      };

  if (undo) {
    toast(`Fișier șters din ${label} (mutat în coș). Poți anula.`, {
      duration: 15_000,
      action: { label: "Anulează", onClick: () => { void undo(); } },
    });
  }
  return { error: null, undo };
}
