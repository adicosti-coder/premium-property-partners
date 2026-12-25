import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isKeywordRetestEligibleReason,
  KEYWORD_AUTO_PARK_REASON,
  keywordAutoZeroReason,
  keywordRetestReasonOrFilter,
} from "../../supabase/functions/_shared/keywordRetest";

/**
 * Regresie 25 decembrie 2026: monitorul de sănătate reactiva după 10 zile
 * orice cuvânt-cheie inactiv cu `auto_disabled_reason` completat, deci o
 * dezactivare manuală sau o curățare aprobată care își nota motivul acolo
 * s-ar fi desfăcut singură, câte 10 cuvinte o dată. Curățarea Storia
 * (60 → 5) a ocolit capcana lăsând motivul gol. Retestarea privește doar
 * dezactivarea automată pentru zero rezultate repetate.
 */
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf-8");

describe("retestare doar pentru dezactivarea automată de zero rezultate", () => {
  it("motivele automate reale intră la retestare", () => {
    expect(isKeywordRetestEligibleReason(KEYWORD_AUTO_PARK_REASON)).toBe(true);
    expect(isKeywordRetestEligibleReason("auto_park_12_consecutive_zero")).toBe(true);
    expect(isKeywordRetestEligibleReason(keywordAutoZeroReason(4))).toBe(true);
    expect(isKeywordRetestEligibleReason("Auto: 4 scanări fără rezultate")).toBe(true);
    expect(isKeywordRetestEligibleReason("Auto: 27 scanări fără rezultate")).toBe(true);
  });

  it("manual, curățare, raport Admin și text liber nu se reactivează singure", () => {
    expect(isKeywordRetestEligibleReason(null)).toBe(false);
    expect(isKeywordRetestEligibleReason(undefined)).toBe(false);
    expect(isKeywordRetestEligibleReason("")).toBe(false);
    // Motivul scris de raportul de eficiență din Admin (acțiune manuală).
    expect(isKeywordRetestEligibleReason("fara_rezultate_raport")).toBe(false);
    // Curățare aprobată / dezactivare manuală cu motiv notat.
    expect(isKeywordRetestEligibleReason("curatare_storia_duplicate")).toBe(false);
    expect(isKeywordRetestEligibleReason("Manual: duplicat, aceeași listă")).toBe(false);
    expect(isKeywordRetestEligibleReason("dezactivat de Adrian")).toBe(false);
  });

  it("variantele aproape-automate nu trec: predicatul e exact, nu pe cuvinte", () => {
    expect(isKeywordRetestEligibleReason("Auto: multe scanări fără rezultate")).toBe(false);
    expect(isKeywordRetestEligibleReason("Auto: 4 scanări fără rezultate (curățare)")).toBe(false);
    expect(isKeywordRetestEligibleReason("auto: 4 scanări fără rezultate")).toBe(false);
    expect(isKeywordRetestEligibleReason("Auto: 4 scanari fara rezultate")).toBe(false);
    expect(isKeywordRetestEligibleReason("auto_park_12_consecutive_zero ")).toBe(false);
    expect(isKeywordRetestEligibleReason("auto_park_8_consecutive_zero")).toBe(false);
  });

  it("filtrul SQL al interogării e același set, nu orice motiv completat", () => {
    const filter = keywordRetestReasonOrFilter();
    expect(filter).toContain("auto_disabled_reason.eq.auto_park_12_consecutive_zero");
    expect(filter).toContain('auto_disabled_reason.like."Auto: % scanări fără rezultate"');
    expect(filter).not.toContain("not.is.null");
  });

  it("monitorul filtrează în SQL și decide cu predicatul; scriitorii folosesc constantele", () => {
    const monitor = read("supabase/functions/scraper-health-monitor/index.ts");
    expect(monitor).toContain(".or(keywordRetestReasonOrFilter())");
    expect(monitor).toContain("isKeywordRetestEligibleReason(kw.auto_disabled_reason");
    expect(monitor).not.toContain('.not("auto_disabled_reason", "is", null)');
    expect(monitor).toContain("keywordAutoZeroReason(Number(kw.consecutive_zero))");

    const collector = read("supabase/functions/scrape-prospects/index.ts");
    expect(collector).toContain("auto_disabled_reason: KEYWORD_AUTO_PARK_REASON");
    expect(collector).not.toContain("'auto_park_12_consecutive_zero'");
  });
});
