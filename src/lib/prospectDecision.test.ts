import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseClient", () => ({ supabase: { rpc: vi.fn() } }));

import {
  capForcePublishIds, dismissReasonFor, isAgencyOverrideError,
  MAX_MANUAL_FORCE_PUBLISH, PROSPECT_DECISION_RPCS,
} from "./prospectDecision";

describe("prospectDecision — calea unică de decizie pe anunț", () => {
  it("deciziile trec doar prin RPC-urile auditate din Triere", () => {
    expect(PROSPECT_DECISION_RPCS).toEqual({
      confirmPrivate: "admin_confirm_prospect_private",
      undoConfirmPrivate: "admin_undo_confirm_prospect_private",
      markAgency: "admin_mark_prospect_agency",
      undoMarkAgency: "admin_undo_mark_prospect_agency",
      dismiss: "admin_dismiss_prospect",
      restore: "admin_restore_prospect",
      updatePhone: "admin_update_prospect_phone",
    });
  });

  it("motivul renunțării se traduce pentru RPC, restul rămâne exact", () => {
    expect(dismissReasonFor("expired")).toBe("expirat");
    expect(dismissReasonFor("manual")).toBe("manual");
    expect(dismissReasonFor("indisponibil")).toBe("indisponibil");
  });

  it("doar refuzul de marcaj agenție deschide override-ul, nu cel de cuvinte-cheie", () => {
    expect(isAgencyOverrideError("Anunț marcat ca agenție — e nevoie de confirmarea separată")).toBe(true);
    expect(isAgencyOverrideError("Titlul, numele sau etichetele conțin cuvinte de agenție — nu poate fi confirmat privat")).toBe(false);
    expect(isAgencyOverrideError("Proprietarul a fost deja contactat")).toBe(false);
    expect(isAgencyOverrideError(null)).toBe(false);
    expect(isAgencyOverrideError(undefined)).toBe(false);
  });

  it("republicarea forțată manuală e plafonată și deduplicată", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `id-${i}`);
    const capped = capForcePublishIds([...ids, "id-0", "id-1"]);
    expect(capped.ids).toHaveLength(MAX_MANUAL_FORCE_PUBLISH);
    expect(capped.truncated).toBe(40 - MAX_MANUAL_FORCE_PUBLISH);
    expect(capForcePublishIds(["a", "a", "b"])).toEqual({ ids: ["a", "b"], truncated: 0 });
    expect(capForcePublishIds([])).toEqual({ ids: [], truncated: 0 });
  });
});
