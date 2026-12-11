import { describe, expect, it } from "vitest";
import { pageFromQuery, parseAnuntulList, parseHomezzList, parseImobiliareOfferLinks } from "../../supabase/functions/scrape-prospects/portalParsers";
import { isLowBalance, parseCreditUsage } from "../../supabase/functions/_shared/firecrawlBalance";

describe("continuous collector list parsers", () => {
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

describe("Firecrawl real balance", () => {
  it("parses /v2/team/credit-usage and flags below 500 remaining", () => {
    expect(parseCreditUsage({ success: true, data: { remainingCredits: 4998, planCredits: 5000, billingPeriodEnd: "2027-01-11T21:18:35Z" } }))
      .toEqual({ remaining: 4998, plan: 5000, periodEnd: "2027-01-11T21:18:35Z" });
    expect(parseCreditUsage({ data: {} })).toBeNull();
    expect(isLowBalance(499)).toBe(true);
    expect(isLowBalance(500)).toBe(false);
  });
});
