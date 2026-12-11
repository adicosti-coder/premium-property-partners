import { describe, expect, it } from "vitest";
import { pageFromQuery, parseAnuntulList, parseHomezzList, parseImobiliareOfferLinks, querySource, sourceAllowed } from "../../supabase/functions/scrape-prospects/portalParsers";
import { isLowBalance, parseCreditUsage, isFirecrawlCreditFailure } from "../../supabase/functions/_shared/firecrawlBalance";

describe("continuous collector list parsers", () => {
  it("Homezz current list provides source price/size/images and overrides stale JSON-LD", () => {
    const data = { props: { pageProps: { initialListings: [
      { url: '/apartament-3-camere-4084419.html', title: 'Apartament 3 camere Iosefin', price: '149.900', currency: '€', city: { name: 'Timisoara, TM' }, subtitle: '3 camere • 73 m²', images: [{url: 'https://homezz.ro/media/j/foto.jpg'}] },
      { url: '/casa-recas-4283109.html', title: 'Casa Recas', city: { name: 'Recas, TM' } },
    ] } } };
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>{"name":"Stale other listing","url":"https://homezz.ro/alta-casa-1234567.html"}`;
    const rows = parseHomezzList(html, 5);
    expect(rows).toHaveLength(1);
    expect(rows[0].markdown).toContain('Preț: 149.900 EUR');
    expect(rows[0].markdown).toContain('3 camere • 73 m²');
    expect(rows[0].markdown).toContain('![](https://homezz.ro/media/j/foto.jpg)');
  });
  it("Homezz: reads individual listings from the JSON-LD list, never the category page", () => {
    const html = `{"@type":"ListItem","position":1,"name":"Apartament 2 camere zona Dambovita, Timisoara","url":"https://homezz.ro/apartament-2-camere-zona-dambovita-timisoara-4279685.html"},
      <a href="https://homezz.ro/vanzare-apartamente/timisoara-tm?page=2">2</a>`;
    const r = parseHomezzList(html, 10);
    expect(r.map((x) => x.url)).toEqual(["https://homezz.ro/apartament-2-camere-zona-dambovita-timisoara-4279685.html"]);
    expect(r[0].title).toBe("Apartament 2 camere zona Dambovita, Timisoara");
  });

  it("Anuntul: keeps Timișoara listings and drops Bucharest ones (Bd. Timișoara)", () => {
    const html = `<a class="x" href="/anunt-inchiriere-apartament-2-camere-timisoara-proprietar-eeyZ6K#a ">Timisoara Proprietar, inchiriez apartament 2 camere</a>
      <a href="/anunt-inchiriere-apartament-2-camere-drumul-taberei-bd-timisoara-N0EGnd">Drumul Taberei 2 camere</a>
      <a href="/anunturi-imobiliare-vanzari/">Vanzari</a>`;
    const r = parseAnuntulList(html, 10);
    expect(r.map((x) => x.url)).toEqual(["https://www.anuntul.ro/anunt-inchiriere-apartament-2-camere-timisoara-proprietar-eeyZ6K"]);
  });

  it("imobiliare.ro fallback: individual /oferta/ links only, deduplicated, JSON-escaped included", () => {
    const html = `<a href="https://www.imobiliare.ro/oferta/apartament-2-camere-iosefin-123456789">x</a>{"url":"\\/oferta\\/apartament-2-camere-iosefin-123456789"} href="/vanzare-apartamente/timisoara?pagina=2"`;
    expect(parseImobiliareOfferLinks(html, 10).map((x) => x.url)).toEqual(["https://www.imobiliare.ro/oferta/apartament-2-camere-iosefin-123456789"]);
  });

  it("deeper-page keywords map to pages 2–3 only", () => {
    expect(pageFromQuery("apartament vanzare timisoara proprietar pagina 3")).toBe(3);
    expect(pageFromQuery("apartament Iosefin timisoara")).toBe(1);
    expect(pageFromQuery("pagina 9")).toBe(1);
  });
});

describe("disabled sources are blocked before networking", () => {
  it("blocks OLX legacy labels, empty site labels, custom/radar requests, Bursa and Facebook", () => {
    const disabled = ['OLX', 'BursaImobiliara.ro', 'Facebook Marketplace'];
    expect(sourceAllowed('Custom', 'apartament Timisoara site:olx.ro', disabled)).toBe(false);
    expect(sourceAllowed('olx.ro', 'apartament', disabled)).toBe(false);
    expect(sourceAllowed('', 'apartament site:bursaimobiliara.ro', disabled)).toBe(false);
    expect(sourceAllowed('General', 'apartament site:facebook.com/groups', disabled)).toBe(false);
    expect(sourceAllowed('Homezz.ro', 'apartament', disabled)).toBe(true);
    expect(querySource('', 'apartament site:imobiliare.ro')).toBe('imobiliare.ro');
  });
});

describe("Firecrawl real balance", () => {
  it("402 and the exact gateway credit-limit failure pause the provider, but arbitrary 403 does not", () => {
    expect(isFirecrawlCreditFailure(402, 'Payment Required')).toBe(true);
    expect(isFirecrawlCreditFailure(403, 'Credit limit reached')).toBe(true);
    expect(isFirecrawlCreditFailure(403, 'Invalid API credentials')).toBe(false);
  });
  it("parses /v2/team/credit-usage and flags below 500 remaining", () => {
    expect(parseCreditUsage({ success: true, data: { remainingCredits: 4998, planCredits: 5000, billingPeriodEnd: "2027-01-11T21:18:35Z" } }))
      .toEqual({ remaining: 4998, plan: 5000, periodEnd: "2027-01-11T21:18:35Z" });
    expect(parseCreditUsage({ data: {} })).toBeNull();
    expect(parseCreditUsage({ data: { remainingCredits: null } })).toBeNull();
    expect(parseCreditUsage({ data: { remainingCredits: -1 } })).toBeNull();
    expect(isLowBalance(499)).toBe(true);
    expect(isLowBalance(500)).toBe(false);
  });
});

import { preserveDiscoveryState } from "../../supabase/functions/keyword-radar-discover/discoveryState";
describe('safe discovery', () => {
  it('keeps manually disabled keywords disabled and keeps scan circuit-breaker metadata', () => {
    expect(preserveDiscoveryState({ volume: 5 }, { is_active: false, metadata: { platform_stats: { OLX: { zero_streak: 8 } } } }))
      .toEqual({ is_active: false, metadata: { volume: 5, platform_stats: { OLX: { zero_streak: 8 } } } });
    expect(preserveDiscoveryState({}, { is_active: true, metadata: {} }).is_active).toBe(true);
    expect(preserveDiscoveryState({ volume: 5 }).is_active).toBe(false);
  });
});

import { createRunState, runScope, runState } from "../../supabase/functions/scrape-prospects/runScope";
describe('per-request collector state', () => {
  it('does not mix reports or proxy budgets across concurrent invocations', async () => {
    const run = (name: string, n: number) => runScope.run(createRunState(), async () => {
      runState().platformReport[name] = { cards: n, searches: 1, failures: 0, last_error: null };
      runState().budget.searchPages = n;
      await Promise.resolve();
      return { report: Object.keys(runState().platformReport), spent: runState().budget.searchPages };
    });
    expect(await Promise.all([run('Homezz.ro', 1), run('imobiliare.ro', 2)]))
      .toEqual([{ report: ['Homezz.ro'], spent: 1 }, { report: ['imobiliare.ro'], spent: 2 }]);
  });
});
