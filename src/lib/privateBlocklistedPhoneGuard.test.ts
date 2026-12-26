import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");
const sql = read("supabase/migrations/20261226020000_garda-privat-numar-agentie.sql");

describe("garda la clasificare: privat pe număr de agenție", () => {
  it("aliniază la intrarea numărului în lista de agenții, nu doar la clasificare", () => {
    expect(sql).toContain("CREATE TRIGGER trg_align_private_on_blocklist_entry");
    expect(sql).toContain("AFTER INSERT OR UPDATE OF phone_normalized ON public.agency_blocklist");
    expect(sql).toContain("EXECUTE FUNCTION public.align_private_on_blocklist_entry()");
  });

  it("atinge doar rândurile privat nemarcate, pe același număr (ultimele 9 cifre)", () => {
    expect(sql).toContain("s.seller_type = 'privat'");
    expect(sql).toContain("s.agency_marked_at IS NULL");
    expect(sql).toContain(
      "right(regexp_replace(COALESCE(s.phone_normalized, s.contact_phone, ''), '\\D', '', 'g'), 9) = p_tail",
    );
    // Niciodată aliniere necondiționată a întregii tabele.
    expect(sql).not.toMatch(/UPDATE public\.prospect_listings SET\s+seller_type = 'agentie'\s*;/);
  });

  it("doar numere complete declanșează alinierea", () => {
    const validPhone = "'^(40|0)(7[0-9]{8}|2[1-6][0-9]{7}|3[1-6][0-9]{7})$'";
    // O dată în trigger, o dată în backfill.
    expect(sql.split(validPhone)).toHaveLength(3);
  });

  it("alinierea e reversibilă, prin mecanismul existent de marcare, cu audit", () => {
    expect(sql).toContain("public._prospect_agency_mark_row(v_id, p_actor, p_root)");
    // Rândurile respinse, sărite de mecanism, își salvează starea veche la fel.
    expect(sql).toContain("agency_mark_prev = jsonb_build_object(");
    expect(sql).toContain("'private_confirmed_at', v_row.private_confirmed_at");
    expect(sql).toContain("INSERT INTO public.admin_audit_log");
    expect(sql).toContain("'prospect.align_private_blocklisted_phone'");
  });

  it("backfill o singură dată pentru privat rămas pe număr deja blocat", () => {
    expect(sql).toContain("FROM public.agency_blocklist");
    expect(sql).toContain("DISTINCT ON (right(regexp_replace(phone_normalized, '\\D', '', 'g'), 9))");
    expect(sql).toContain("public._align_private_on_blocklisted_phone(");
  });

  it("nu deschide funcțiile spre anon sau authenticated", () => {
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public._align_private_on_blocklisted_phone(text, uuid, uuid, uuid, text)",
    );
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.align_private_on_blocklist_entry()");
    expect(sql).not.toContain("GRANT EXECUTE");
    expect(sql).not.toContain("CREATE POLICY");
  });
});
