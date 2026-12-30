import { describe, expect, it } from "vitest";
import { completeListingFields, detectZone, listingDescriptionSnippet, pageFromQuery, parseAnuntulList, parseDetailFacts, parseHomezzList, parseImobiliareList, parseImobiliareOfferLinks, parseLabelledListingPrice, parseListingPrice, parsePubli24Cards, extractPubli24GalleryImages, parseRoomsCount, parseStoriaList, sellerVerdictFromObject, parseSurfaceSqm, querySource, sourceAllowed } from "../../supabase/functions/scrape-prospects/portalParsers";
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


  it("Storia: promoted agency in the PRIVATE list is dropped, owner kept, unknown only to review (25 dec 2026)", () => {
    // Filtrul ownerTypeSingleSelect=PRIVATE e moale: agenția promovată
    // rămâne în pagină cu eticheta „Agenție imobiliară”, proprietarul cu
    // „Proprietar”. Verdictul serializat (advertType) bate eticheta.
    const nextData = { props: { pageProps: { searchAds: { items: [
      { slug: 'apartament-agentie-IDaaa1', advertType: 'AGENCY' },
      { slug: 'apartament-proprietar-IDbbb2', advertType: 'PRIVATE', isPrivate: true },
      { slug: 'apartament-dezvoltator-IDccc3', advertType: 'DEVELOPER' },
    ] } } } };
    const ld = { '@type': 'AggregateOffer', offers: [
      { '@type': 'Offer', url: 'https://www.storia.ro/ro/oferta/apartament-agentie-IDaaa1', name: 'AX100 Apartament 2 camere', price: 120000, itemOffered: { numberOfRooms: 2, floorSize: { value: 55 }, description: 'direct proprietar, fara comision' } },
      { '@type': 'Offer', url: 'https://www.storia.ro/ro/oferta/apartament-proprietar-IDbbb2', name: 'Apartament 2 camere Iosefin', price: 110000, itemOffered: { numberOfRooms: 2, floorSize: { value: 54 }, description: 'vand apartament, fara agentii' } },
      { '@type': 'Offer', url: 'https://www.storia.ro/ro/oferta/apartament-dezvoltator-IDccc3', name: 'Apartament nou ansamblu', price: 130000, itemOffered: { numberOfRooms: 2, floorSize: { value: 56 } } },
      { '@type': 'Offer', url: 'https://www.storia.ro/ro/oferta/apartament-necunoscut-IDddd4', name: 'Apartament 3 camere Fabric', price: 140000, itemOffered: { numberOfRooms: 3, floorSize: { value: 70 } } },
    ] };
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script>`
      + `<script type="application/ld+json">${JSON.stringify(ld)}</script>`
      + `<a href="/ro/oferta/apartament-agentie-IDaaa1">AX100 Apartament 2 camere</a><span>OXIA Agenție imobiliară</span>`
      + `<a href="/ro/oferta/apartament-proprietar-IDbbb2">Apartament 2 camere Iosefin</a><span>Proprietar</span>`;
    const stats = { agencyRejected: 0, privateKept: 0, unknownKept: 0 };
    const rows = parseStoriaList(html, 10, new Set(), stats);
    expect(rows.map((r) => r.url)).toEqual([
      'https://www.storia.ro/ro/oferta/apartament-proprietar-IDbbb2',
      'https://www.storia.ro/ro/oferta/apartament-necunoscut-IDddd4',
    ]);
    expect(rows[0].ownerList).toBe(true);
    expect(rows[0].sellerVerdict).toBe('private');
    expect(rows[0].markdown).toContain('Tip vânzător: Proprietar');
    // Necunoscutul nu mai e marcat listă de proprietari confirmată.
    expect(rows[1].ownerList).toBe(false);
    expect(rows[1].ownerReview).toBe(true);
    expect(stats).toEqual({ agencyRejected: 2, privateKept: 1, unknownKept: 1 });
  });

  it("Storia: visible card label alone drops the agency and does not consume the cap", () => {
    const html = `<a href="/ro/oferta/apartament-agentie-IDaaa1">AX100 Apartament 2 camere Elisabetin</a><p>Elisabetin, Timisoara</p><span>Primum Agenție imobiliară</span>`
      + `<a href="/ro/oferta/apartament-proprietar-IDbbb2">Apartament 2 camere Iosefin proprietar</a><p>Iosefin, Timisoara</p><span>Proprietar</span>`;
    const stats = { agencyRejected: 0, privateKept: 0, unknownKept: 0 };
    const rows = parseStoriaList(html, 1, new Set(), stats);
    expect(rows.map((r) => r.url)).toEqual(['https://www.storia.ro/ro/oferta/apartament-proprietar-IDbbb2']);
    expect(stats.agencyRejected).toBe(1);
  });

  it("Homezz: seller type in list data drops agencies before hydration, private is ownerList, unknown to review (25 dec 2026)", () => {
    const data = { props: { pageProps: { initialListings: [
      { url: '/apartament-agentie-1111111.html', title: 'AX100 Apartament 2 camere', price: '120.000', currency: '€', city: { name: 'Timisoara, TM' }, sellerType: 'agency' },
      { url: '/apartament-proprietar-2222222.html', title: 'Apartament 2 camere Iosefin', price: '110.000', currency: '€', city: { name: 'Timisoara, TM' }, subtitle: '2 camere • 54 m²', seller: { type: 'Persoană fizică' } },
      { url: '/apartament-necunoscut-3333333.html', title: 'Apartament 3 camere Fabric', price: '140.000', currency: '€', city: { name: 'Timisoara, TM' } },
      { url: '/apartament-dezvoltator-4444444.html', title: 'Apartament nou ansamblu', price: '130.000', currency: '€', city: { name: 'Timisoara, TM' }, advertiser: { type: 'developer' } },
    ] } } };
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
    const stats = { agencyRejected: 0, privateKept: 0, unknownKept: 0 };
    const rows = parseHomezzList(html, 10, new Set(), stats);
    expect(rows.map((r) => r.url)).toEqual([
      'https://homezz.ro/apartament-proprietar-2222222.html',
      'https://homezz.ro/apartament-necunoscut-3333333.html',
    ]);
    expect(rows[0].ownerList).toBe(true);
    expect(rows[0].markdown).toContain('Tip vânzător: Persoană fizică');
    expect(rows[1].ownerList).toBe(false);
    expect(rows[1].ownerReview).toBe(true);
    expect(stats).toEqual({ agencyRejected: 2, privateKept: 1, unknownKept: 1 });
  });

  it("seller verdict reads only explicit seller keys, never title/description words", () => {
    expect(sellerVerdictFromObject({ title: 'direct proprietar, fara agentii', description: 'agentie imobiliara' })).toBe('unknown');
    expect(sellerVerdictFromObject({ advertType: 'PRIVATE' })).toBe('private');
    expect(sellerVerdictFromObject({ isPrivate: false })).toBe('agency');
    expect(sellerVerdictFromObject({ agency: { name: 'OXIA' } })).toBe('agency');
    expect(sellerVerdictFromObject({ seller: { type: 'particular' } })).toBe('private');
  });

  it("Anuntul: keeps Timișoara listings and drops Bucharest ones (Bd. Timișoara)", () => {
    const html = `<a class="x" href="/anunt-inchiriere-apartament-2-camere-timisoara-proprietar-eeyZ6K#a ">Timisoara Proprietar, inchiriez apartament 2 camere</a>
      <a href="/anunt-inchiriere-apartament-2-camere-drumul-taberei-bd-timisoara-N0EGnd">Drumul Taberei 2 camere</a>
      <a href="/anunturi-imobiliare-vanzari/">Vanzari</a>`;
    const r = parseAnuntulList(html, 10);
    expect(r.map((x) => x.url)).toEqual(["https://www.anuntul.ro/anunt-inchiriere-apartament-2-camere-timisoara-proprietar-eeyZ6K"]);
  });

  it("Anuntul: card price/photo/surface outside the anchor reach markdown (16 dec 2026)", () => {
    const html = `<div class="card"><img src="https://stor0.anuntul.ro/media/foto/landscape/2026/11/5/452120581.png">
      <span>169.900 €</span>
      <a href="/anunt-vanzare-apartament-4-camere-timisoara-modern-xYz123">Apartament 4 camere decomandat zona Modern Timisoara</a>
      <p>Suprafata 97 mp An 1994 Decomandat Etaj 7 din 8</p></div>
      <div class="card"><img src="https://stor0.anuntul.ro/media/foto/landscape/2026/12/11/452326196.jpg">
      <span>68.000 €</span>
      <a href="/anunt-vanzare-garsoniera-timisoara-chisoda-aBc456">Garsoniera tip penthouse zona centrala Chisoda</a>
      <p>Suprafata 40 mp An 2019</p></div>`;
    const r = parseAnuntulList(html, 10);
    expect(r).toHaveLength(2);
    expect(r[0].markdown).toContain('Preț: 169.900 €');
    expect(r[0].markdown).toContain('Suprafață: 97 mp');
    expect(r[0].markdown).toContain('![](https://stor0.anuntul.ro/media/foto/landscape/2026/11/5/452120581.png)');
    expect(r[1].markdown).toContain('Preț: 68.000 €');
    expect(r[1].markdown).not.toContain('169.900');
  });

  it("Anuntul: price after the anchor does not crash the list (17 dec 2026 trim crash)", () => {
    // Live card order is anchor first, price after it; String.match with /g
    // returned full-match strings, price[1] was undefined and .trim() threw,
    // killing both evening runs with 0 cards. A price-less card must survive too.
    const html = `<div class="card"><a href="/anunt-vanzare-penthouse-timisoara-botanic-aBc456">Penthouse pozitionat pe partea de Sud-Vest Botanic</a>
      <p>Suprafata 177 mp An 2024</p></div>
      <div class="card"><a href="/anunt-vanzare-apartament-2-camere-timisoara-ateneo-xYz123">Apartament 2 camere Ateneo Timisoara open space</a>
      <span>115.000 €</span><p>Suprafata 55 mp An 2024 Etaj 10 din 11</p></div>`;
    const r = parseAnuntulList(html, 10);
    expect(r).toHaveLength(2);
    expect(r[0].markdown).toContain('Suprafață: 177 mp');
    expect(r[0].markdown).not.toContain('115.000');
    expect(r[1].markdown).toContain('Preț: 115.000 €');
    expect(r[1].markdown).toContain('Suprafață: 55 mp');
  });

  it("Publi24: surface is the m2 after the pipe, not EUR/m2 (16 dec 2026)", () => {
    const html = `<div class="article-item">
      <a href="https://www.publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/anunt/apartament-4-camere-elisabetin/abc123.html"><img src="https://s3.publi24.ro/vertical-ro-x/top/20260912/1106/foto.webp" alt="Apartament 4 camere zona Elisabetin"></a>
      <h2 class="article-title">Apartament 4 camere zona Elisabetin</h2>
      <p class="article-description">suprafata utila de 120 mp</p>
      <p class="article-short-info">1 625 EUR/m2 | 120 m2</p>
      <p class="article-location">Balcescu, Timisoara, Timis</p>
      <span class="article-price">195 000 EUR</span></div>`;
    const r = parsePubli24Cards(html);
    expect(r).toHaveLength(1);
    expect(r[0].markdown).toContain('Preț: 195 000 EUR');
    expect(r[0].markdown).toContain('Suprafață: 120 mp');
    expect(r[0].markdown).toContain('![](https://s3.publi24.ro/vertical-ro-x/top/20260912/1106/foto.webp)');
  });

  it("Publi24 gallery: detail page yields all photos, deduped by file (30 dec 2026, Sorlea 1 of 4)", () => {
    const html = `<meta property="og:image" content="https://s3.publi24.ro/vertical-ro-f646bd5a/extralarge/20191122/1719/a47b412e1e57f304b1f27ffb5cd1d06d.jpg">
      <img src="https://s3.publi24.ro/vertical-ro-f646bd5a/top/20191122/1719/a47b412e1e57f304b1f27ffb5cd1d06d.jpg">
      <img data-src="https://s3.publi24.ro/vertical-ro-f646bd5a/top/20191122/1719/520e77559a87e5690fd678337b4cc098.jpg">
      <img src="https://s3.publi24.ro/vertical-ro-f646bd5a/top/20191122/1719/7f22126688a50c784391803cb72ad13d.jpg">
      <img src="https://s3.publi24.ro/vertical-ro-f646bd5a/top/20191122/1719/331151a16f284eab8307331491c86850.jpg">`;
    const imgs = extractPubli24GalleryImages(html);
    expect(imgs).toHaveLength(4);
    expect(imgs[1]).toContain('520e7755');
  });

  it("surface decimal survives collection: 54,5 / 54.5 mp is 54.5, never 545 or 5 (17 dec 2026)", () => {
    expect(parseSurfaceSqm("Apartament nou cu 2 camere, Complex Ateneo, 54.5 mp, direct de la proprietar")).toBe(54.5);
    expect(parseSurfaceSqm("54,5 mp utili, balcon mare 11 mp")).toBe(54.5);
    expect(parseSurfaceSqm("Suprafață utilă: 54,5 mp, balcon 11 mp")).toBe(54.5);
    // Forma generică „55 m2” trece; prețul pe metru pătrat niciodată.
    expect(parseSurfaceSqm("2 364 EUR/m2 | 55 m2")).toBe(55);
    expect(parseSurfaceSqm("2 364 EUR/m2")).toBeNull();
    expect(parseSurfaceSqm("Suprafata 97 mp An 1994")).toBe(97);
    expect(parseSurfaceSqm("fără suprafață")).toBeNull();
  });

  it("Publi24 surface forms: specs commas, aproximativ, metri utili (21 dec 2026)", () => {
    // Live detail specs read "Suprafata utila, 52, m2"; owners scoring
    // 43–52 stayed incomplete although the page shows the surface.
    expect(parseSurfaceSqm("Suprafata utila, 52, m2, Numar camere, 2 camere")).toBe(52);
    expect(parseSurfaceSqm("Suprafață de aproximativ 115 m2, ultracentral")).toBe(115);
    expect(parseSurfaceSqm("87 metri utili in conformitate cu Certificatul Energetic")).toBe(87);
    expect(parseSurfaceSqm("420 EUR 8 EUR/m2")).toBeNull();
    expect(parseSurfaceSqm("la 500 metri de centru")).toBeNull();
  });

  it("Publi24 card without short-info takes the labelled surface, never the yard", () => {
    const html = `
      <div class="article-item">
        <a href="https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/anunt/casa-3-camere/abc.html">
        <h2 class="article-title">Casa de vanzare 3 camere - curte</h2></a>
        <span class="article-price">135 000 EUR</span>
        <p class="article-description">Apartament Casa, 87 metri utili, curte de 103 mp.</p>
        <p class="article-location">Timisoara</p>
      </div>
      <div class="article-item">
        <a href="https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/anunt/apartament-2-camere/def.html">
        <h2 class="article-title">Apartament 2 camere</h2></a>
        <span class="article-price">86 000 EUR</span>
        <p class="article-description">Balcon mare, curte de 103 mp.</p>
      </div>`;
    const r = parsePubli24Cards(html);
    expect(r).toHaveLength(2);
    expect(r[0].markdown).toContain("Suprafață: 87 mp");
    expect(r[1].markdown).not.toContain("Suprafață:");
  });

  it("Publi24 rooms: category URL and dormitoare+living complete the card (21 dec 2026)", () => {
    // The 3 active Publi24 listings without rooms were private owners
    // scoring 77–82; none of the titles says "N camere", but every URL
    // carries /apartamente-N-camere/.
    const card = (href: string, title: string, short: string) => `
      <div class="article-item">
        <a href="${href}"><h2 class="article-title">${title}</h2></a>
        <span class="article-price">100 000 EUR</span>
        <p class="article-description">${short}</p>
        <p class="article-location">Timisoara</p>
      </div>`;
    const r = parsePubli24Cards([
      card("https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/apartamente-3-camere/anunt/apartament-elegant/abc.html",
        "Apartament elegant la casă | 2 dormitoare + living open space | curte proprie", "Zona liniștită de case."),
      card("https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/apartamente-2-camere/anunt/proprietar-inchiriez/def.html",
        "Proprietar inchiriez apartament in centr", "Apartament decomandat, mobilat utilat."),
      card("https://publi24.ro/anunturi/imobiliare/de-inchiriat/apartamente/apartamente-3-camere/anunt/apartament-70-mp/ghi.html",
        "Apartament 70 mp la vilă | Complex Studențesc", "Apartament spațios, proprietar."),
      // Explicit text wins over the URL category (324/329 match live;
      // the mismatches carry a contrary explicit mention).
      card("https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/apartamente-3-camere/anunt/apartament-nou/jkl.html",
        "Apartament imobil nou 4 camere", "Finisaje de calitate."),
      card("https://publi24.ro/anunturi/imobiliare/de-inchiriat/apartamente/garsoniera/anunt/garsoniera-umt/mno.html",
        "De inchiriat zona UMT", "Mobilată, utilată."),
    ].join("\n"));
    expect(r).toHaveLength(5);
    expect(r[0].markdown).toContain("3 camere");
    expect(r[1].markdown).toContain("2 camere");
    expect(r[2].markdown).toContain("3 camere");
    expect(r[3].markdown).toContain("4 camere");
    expect(r[3].markdown).not.toContain("3 camere");
    expect(r[4].markdown).toContain("1 camere");
    // Labelled specs and the decimal form: "1,5 camere" is never 5.
    expect(parseRoomsCount("Numar camere, 3, Suprafata utila, 70, m2")).toBe(3);
    expect(parseRoomsCount("1,5 camere Lipovei")).toBeNull();
    expect(parseRoomsCount("2 dormitoare, bucatarie separata")).toBeNull();
    const f = parseDetailFacts("<body><p>Numar camere, 3, Suprafata utila, 70, m2</p></body>");
    expect(f.rooms).toBe(3);
    expect(f.size).toBe(70);
  });

  it("Publi24 rental price: card fact wins, rent forms pass, guarantee never (21 dec 2026)", () => {
    // Live case: description said "chirie 400eur", the card said 350 EUR
    // and 400 was saved — the extractor took the first "euro" in
    // title+description, ahead of the card's labelled fact.
    expect(parseListingPrice("inchirieri\nchirie 400eur. Apartament pretabil.\nPreț: 350 EUR · Suprafață: 60 m²"))
      .toEqual({ price: 350, currency: "EUR" });
    expect(parseListingPrice("420 euro pe lună plus garanție.")).toEqual({ price: 420, currency: "EUR" });
    expect(parseListingPrice("Pret: 180 Euro chiria luna + 180 Euro garantie.")).toEqual({ price: 180, currency: "EUR" });
    expect(parseListingPrice("garanție 500 euro, chirie 420 euro")).toEqual({ price: 420, currency: "EUR" });
    // Rent forms without a written currency, and lei under the old 500 floor.
    expect(parseListingPrice("chirie 420/lună, mobilat")).toEqual({ price: 420, currency: "EUR" });
    expect(parseListingPrice("1.800 lei/lună")).toEqual({ price: 1800, currency: "RON" });
    expect(parseListingPrice("450 lei pe lună")).toEqual({ price: 450, currency: "RON" });
    // Sale forms unchanged; EUR/m2 is never the price.
    expect(parseListingPrice("Preț: 195 000 EUR · Suprafață: 120 mp")).toEqual({ price: 195000, currency: "EUR" });
    expect(parseListingPrice("1 625 EUR/m2 | 120 m2")).toBeNull();
    expect(parseListingPrice("Apartament 2 camere, 60 mp, fără preț scris")).toBeNull();
  });

  it("imobiliare.ro: HTML card facts complete the slug-only JSON row, agency never re-added (21 dec 2026)", () => {
    // Live shape: Firecrawl 'html' strips scripts, serialized cards carry
    // only url/image (slug title, no price/surface), visible card shows
    // title/price/zone. All 12 phone-recovered listings on 21 dec 2026
    // were without price, 11 without surface.
    const html = `
      {"id":275964315,"url":"/oferta/apartament-de-vanzare-timisoara-lipovei-2-camere-275964315","image":"https://i.roamcdn.net/x/foto.jpg"}
      {"id":276000001,"url":"/oferta/apartament-de-vanzare-timisoara-aradului-3-camere-276000001","sellerType":"agency"}
      <div><a href="/oferta/apartament-de-vanzare-timisoara-lipovei-2-camere-275964315"><img alt="Apartament decomandat cu 2 camere în zona Lipovei" src="https://i.roamcdn.net/x/foto.jpg"></a>
      <p>Apartamentul dispune de o suprafata utila de 40.4mp. Parcare 8.236 euro.</p>
      <h2>Apartament decomandat cu 2 camere în zona Lipovei</h2><span>108.860 €</span><span>Lipovei, Timișoara</span></div>
      <div><a href="https://www.imobiliare.ro/oferta/apartament-de-vanzare-timisoara-aradului-3-camere-276000001"><img alt="Agency flat"></a>
      <h2>Agency flat 3 camere</h2><span>150.000 €</span><p>Suprafata 80 mp</p></div>
      <div><a href="/oferta/apartament-de-inchiriat-timisoara-torontalului-mobilat-2-camere-276101710"><img alt="Proprietar închiriez apartament cu 2 camere de lux nou"></a>
      <p>Suprafata utila 55 mp, mobilat</p>
      <h2>Proprietar închiriez apartament cu 2 camere de lux nou</h2><span>550 €</span></div>`;
    const r = parseImobiliareList(html, 10);
    expect(r.map((x) => x.url)).toEqual([
      "https://www.imobiliare.ro/oferta/apartament-de-vanzare-timisoara-lipovei-2-camere-275964315",
      "https://www.imobiliare.ro/oferta/apartament-de-inchiriat-timisoara-torontalului-mobilat-2-camere-276101710",
    ]);
    expect(r[0].title).toBe("Apartament decomandat cu 2 camere în zona Lipovei");
    expect(r[0].markdown).toContain("Preț: 108.860 €");
    expect(r[0].markdown).not.toContain("8.236");
    expect(r[0].markdown).toContain("Suprafață: 40.4 mp");
    expect(r[1].markdown).toContain("Preț: 550 €");
    expect(r[1].markdown).toContain("Suprafață: 55 mp");
  });

  it("imobiliare.ro detail: visible title/description facts when payload is stripped (21 dec 2026)", () => {
    const html = `<html><head><title>Apartament decomandat cu 2 camere în zona Lipovei, Timișoara preț 108.860 € | Imobiliare.ro</title></head>
      <body><p>Prețuri parcare de la 8.236 euro. Apartamentul dispune de o suprafata utila de 40.4mp, 2 camere.</p></body></html>`;
    const f = parseDetailFacts(html);
    expect(f.price).toBe(108860);
    expect(f.size).toBe(40.4);
    expect(f.rooms).toBe(2);
    expect(parseSurfaceSqm("suprafata utila de 40.4mp")).toBe(40.4);
  });

  it("imobiliare.ro fallback: individual /oferta/ links only, deduplicated, JSON-escaped included", () => {
    const html = `<a href="https://www.imobiliare.ro/oferta/apartament-2-camere-iosefin-123456789">x</a>{"url":"\\/oferta\\/apartament-2-camere-iosefin-123456789"} href="/vanzare-apartamente/timisoara?pagina=2"`;
    expect(parseImobiliareOfferLinks(html, 10).map((x) => x.url)).toEqual(["https://www.imobiliare.ro/oferta/apartament-2-camere-iosefin-123456789"]);
  });

  it("completare câmpuri: cele 4 cazuri live din 25 dec 2026", () => {
    // 1. Publi24 Centru, închiriere 420 €: camerele doar în categoria
    // din URL; suprafața nu e nicăieri în textul salvat — rămâne goală,
    // sincer, până la pagina de detaliu.
    expect(completeListingFields(
      { price: 420, size: null, rooms: null },
      "Proprietar inchiriez apartament in centr",
      "inchiriez apartament decomandat, mobilat utilat, balcon mare. 420 euro pe lună plus garanție.",
      "https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/apartamente-2-camere/anunt/x/abc.html",
    )).toEqual({ rooms: 2 });
    // 2. Publi24 Centru, vânzare 180.000 €, 5 camere: suprafața era
    // scrisă în descrierea deja salvată.
    expect(completeListingFields(
      { price: 180000, size: null, rooms: 5 },
      "Proprietar vând apartament ultracentral",
      "Proprietar vând apartament cu 5 camere. Suprafață de aproximativ 115 m2, ultracentral, lângă Piața Unirii.",
      "https://publi24.ro/anunturi/imobiliare/de-vanzare/apartamente/apartamente-4-camere/anunt/y/def.html",
    )).toEqual({ size: 115 });
    // 3–4. imobiliare.ro Circumvalațiunii/Take Ionescu: prețul și
    // suprafața doar ca fapte etichetate pe pagina de detaliu, suprafața
    // fără unitate; suma generică (parcarea) nu devine preț.
    const detail = parseDetailFacts(`<html><head><title>Apartament De Inchiriat Timisoara Circumvalatiunii Mobilat 2 Camere | Imobiliare.ro</title></head>
      <body><p>Parcare 8.236 euro. Preț: 450 €/lună</p><p>Suprafață utilă: 55 · Camere: 2</p></body></html>`);
    expect(detail.price).toBe(450);
    expect(detail.size).toBe(55);
    expect(detail.rooms).toBe(2);
    expect(completeListingFields(
      { price: null, size: null, rooms: 4 },
      "Preț: 700 €/lună · Suprafață utilă: 98",
      "Apartament De Inchiriat Timisoara Take Ionescu Mobilat 4 Camere",
      "https://imobiliare.ro/oferta/apartament-de-inchiriat-timisoara-take-ionescu-mobilat-4-camere-276173516",
    )).toEqual({ price: 700, size: 98 });
  });

  it("completare câmpuri: niciodată suprascriere, etichetat bate generic, RON convertit", () => {
    // Câmpurile complete (întreținute de om) rămân neatinse.
    expect(completeListingFields(
      { price: 500, size: 60, rooms: 2 },
      "Preț: 999 € · Suprafață: 120 mp · 5 camere", "", "",
    )).toEqual({});
    // Balconul/curtea generice nu bat suprafața etichetată salvată.
    expect(completeListingFields(
      { price: null, size: null, rooms: null },
      "Balcon mare 11 mp, curte 103 mp. Chirie 1.800 lei/lună, garanție 1.800 lei.",
      "Suprafață utilă: 54,5 mp", "",
    )).toEqual({ price: 360, size: 54.5 });
    // Formele noi de suprafață și negativele lor.
    expect(parseSurfaceSqm("Apartament 55 m2, mobilat")).toBe(55);
    expect(parseSurfaceSqm("Suprafață utilă: 55")).toBe(55);
    expect(parseSurfaceSqm("Suprafață mare, 2 camere, etaj 3")).toBeNull();
    expect(parseLabelledListingPrice("Parcare 8.236 euro, garanție 500 euro")).toBeNull();
  });

  it("imobiliare.ro: faptele etichetate din descrierea cardului JSON completează cheile lipsă", () => {
    const html = `{"id":276297543,"url":"/oferta/apartament-de-inchiriat-timisoara-circumvalatiunii-mobilat-2-camere-276297543","title":"Apartament De Inchiriat Timisoara Circumvalatiunii Mobilat 2 Camere","descriptionPreview":"Suprafata utila 55 mp, mobilat. Chirie 450 euro pe luna, garantie 450 euro. Parcare 8.236 euro."}`;
    const r = parseImobiliareList(html, 10);
    expect(r).toHaveLength(1);
    expect(r[0].markdown).toContain("Preț: 450 EUR");
    expect(r[0].markdown).toContain("Suprafață: 55 mp");
    expect(r[0].markdown).toContain("2 camere");
    expect(r[0].markdown).not.toContain("Preț: 8236");
  });

  it("descrierea salvată păstrează faptele etichetate de la coada cardului", () => {
    const long = `${"Apartament decomandat mobilat utilat. ".repeat(12)}\nPreț: 420 EUR · Suprafață: 52 mp · 2 camere`;
    const snippet = listingDescriptionSnippet(long);
    expect(snippet).toContain("Preț: 420 EUR · Suprafață: 52 mp · 2 camere");
    expect(snippet!.length).toBeLessThanOrEqual(300);
    expect(listingDescriptionSnippet("scurt")).toBe("scurt");
    expect(listingDescriptionSnippet("")).toBeNull();
  });

  it("Anuntul: HTML entities in card titles are decoded at collection", () => {
    const html = `<a href="/anunt-inchiriere-apartament-2-camere-timisoara-proprietar-eeyZ6K">Zona Calea Sagului de &#238;nchiriat &amp; mobilat</a>`;
    const r = parseAnuntulList(html, 10);
    expect(r[0].title).toBe("Zona Calea Sagului de închiriat & mobilat");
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

describe("detectZone — completarea zonei la colectare (21 dec 2026)", () => {
  it("formele reale ale proprietarilor activi cu zona null", () => {
    expect(detectZone("Medicinei De inchiriat apartament in zona Medicinei")).toBe("Medicina");
    expect(detectZone("Apartament De Inchiriat Timisoara Calea Urseni Mobilat 2 Camere")).toBe("Urseni");
    expect(detectZone("OFERTA | Apartament cu 2 camere | Tmisoara , Modern")).toBe("Modern");
    expect(detectZone("Garsoniera situata in Complexul Studentesc et 3")).toBe("Complex Studențesc");
    expect(detectZone("apartament cu 1 camera, la parter, in zona AEM, ocupabila imediat")).toBe("AEM");
    expect(detectZone("Complex langa Facultatea de drept 250 euro")).toBe("Complex Studențesc");
  });
  it("strada exactă și încălzirea nu devin zonă", () => {
    expect(detectZone("Localizare: Timisoara, Simion Barnutiu, centrala proprie")).toBeNull();
    expect(detectZone("apartament amenajat modern, centrala termica, bloc nou")).toBeNull();
    expect(detectZone("Inchiriez garsoniera in Timisoara")).toBeNull();
  });
  it("zonele existente rămân, cu sufixe de articulare", () => {
    expect(detectZone("apartament in Fabricii, langa piata")).toBe("Fabric");
    expect(detectZone("zona Dambovitei, 2 camere")).toBe("Dâmbovița");
    expect(detectZone("apartament zona lipovei aradului")).toBe("Lipovei-Aradului");
    expect(detectZone("Calea Sagului, bloc nou")).toBe("Șagului");
    expect(detectZone("zona centrala, langa opera")).toBe("Centru");
  });
});
