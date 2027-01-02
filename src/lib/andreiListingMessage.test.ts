import { describe, expect, it } from "vitest";
import {
  andreiListingMessagePrompt, andreiMessageGuard, fallbackAndreiListingMessage,
  listingFactsText, listingImageUrls, parseAndreiListingMessage, personalizedTemplateZone,
} from "../../supabase/functions/_shared/andreiListingMessage";

const listing = {
  title: "Apartament 2 camere Iosefin, balcon",
  description: "Living luminos, bucătărie deschisă, mobilat complet. Telefon 0724000000.",
  zone: "Iosefin", location: "Iosefin", price: 95000, currency: "EUR",
  rooms: 2, size: 55, category: "vanzare",
  images: [
    "https://imobiliare.ro/poza1.jpg",
    { url: "https://imobiliare.ro/poza2.jpg" },
    "https://imobiliare.ro/poza1.jpg",
    "http://nesigur.example/poza.jpg",
    "https://olx.ro/poza3.jpg",
    "https://olx.ro/poza4.jpg",
    "https://olx.ro/poza5.jpg",
  ],
};

describe("andreiListingMessage", () => {
  it("pozele sunt https, unice, maximum 4", () => {
    expect(listingImageUrls(listing.images)).toEqual([
      "https://imobiliare.ro/poza1.jpg",
      "https://imobiliare.ro/poza2.jpg",
      "https://olx.ro/poza3.jpg",
      "https://olx.ro/poza4.jpg",
    ]);
    expect(listingImageUrls(null)).toEqual([]);
    expect(listingImageUrls("x")).toEqual([]);
  });

  it("promptul e anonimizat și poartă cifrele aprobate", () => {
    const prompt = andreiListingMessagePrompt(listing, 4);
    expect(prompt).toContain("19 proprietăți administrate");
    expect(prompt).toContain("9,7/10 pe Booking.com din 594");
    expect(prompt).toContain("Starter 15%");
    expect(prompt).toContain("Premium 25%");
    expect(prompt).toContain("până la 9,4% net");
    expect(prompt).not.toContain("0724000000");
    expect(listingFactsText(listing)).not.toContain("contact");
  });

  it("mesajul bun al modelului trece gărziile", () => {
    const msg = parseAndreiListingMessage(JSON.stringify({
      observatie: "living luminos cu balcon și bucătărie deschisă, gata de primit oaspeți",
      mesaj_continuare:
        "Mulțumim pentru răspuns! Livingul luminos cu balcon se prezintă foarte bine. " +
        "Îl preluăm gratuit pe realtrust.ro, exact cu prețul aprobat de dumneavoastră, fără exclusivitate. " +
        "Publicăm varianta din previzualizare sau doriți o corectură înainte?",
    }));
    expect(msg?.fromModel).toBe(true);
    expect(msg?.observation).toContain("balcon");
  });

  it("gărziile resping randament peste 9,4%, garanții și cifre inventate", () => {
    const bad = (continuation: string) =>
      parseAndreiListingMessage(JSON.stringify({ observatie: "living luminos cu balcon", mesaj_continuare: continuation }));
    expect(bad("Randamentul e de 12% net pe an, sigur.")).toBeNull();
    expect(bad("Vă garantăm ocuparea tot anul.")).toBeNull();
    expect(bad("Fotografiile profesionale sunt gratuite la noi.")).toBeNull();
    expect(bad("Comisionul e doar 10% + TVA.")).toBeNull();
    expect(bad("Avem clienți calificați care caută exact în această zonă.")).toBeNull();
    expect(bad("Înțeleg perfect, vă trimit simularea.")).toBeNull();
    expect(bad("Doar azi vă putem ajuta, nu ratați ocazia.")).toBeNull();
    // Etapa preluării: fără dovada cazărilor/Booking, fără regim hotelier.
    expect(bad("Administrăm 17 cazări, scor 9,7/10 pe Booking.com.")).toBeNull();
    expect(bad("Administrăm 19 cazări, scor 9,7/10 pe Booking.com.")).toBeNull();
    expect(bad("Îl administrăm în regim hotelier, vă trimit simularea.")).toBeNull();
    expect(bad("Detalii pe https://exemplu.ro sau la 0724000000.")).toBeNull();
    expect(parseAndreiListingMessage(JSON.stringify({
      observatie: "apartament de 3 camere cu balcon",
      mesaj_continuare: "Mulțumim pentru răspuns! Vă interesează vânzarea sau administrarea?",
    }))).toBeNull();
    expect(parseAndreiListingMessage("nu e json")).toBeNull();
    expect(andreiMessageGuard("living luminos", "Preluat gratuit, fără exclusivitate, retragere oricând.")).toBeNull();
  });

  it("rezerva deterministă folosește faptele anunțului, fără promisiuni", () => {
    const msg = fallbackAndreiListingMessage(listing);
    expect(msg.fromModel).toBe(false);
    expect(msg.continuation).toContain("2 camere, 55 mp");
    expect(msg.continuation).toContain("Iosefin");
    expect(msg.continuation).toContain("prelua gratuit pe realtrust.ro");
    expect(msg.continuation).toContain("exact cu prețul și detaliile aprobate de dumneavoastră");
    expect(msg.continuation).toContain("0 lei la listare, fără exclusivitate, retragere oricând");
    expect(msg.continuation).toContain("filtrăm cererile");
    expect(msg.continuation).toContain("Publicăm varianta din previzualizare sau doriți o corectură înainte?");
    expect(msg.continuation).not.toMatch(/garant|%/);
  });

  it("rezerva pentru închiriere e tot preluarea, cu chiria, fără regim hotelier", () => {
    const msg = fallbackAndreiListingMessage({ ...listing, category: "inchiriere" });
    expect(msg.continuation).toContain("exact cu chiria și detaliile aprobate de dumneavoastră");
    expect(msg.continuation).not.toMatch(/\d+ cazări|Booking|regim hotelier|9,4%/);
    expect(msg.continuation.length).toBeLessThanOrEqual(420);
  });

  it("suprafața suspectă (545 mp la 2 camere) nu intră în mesaj", () => {
    const suspect = { ...listing, zone: "Torontalului", location: "Torontalului", size: 545 };
    expect(personalizedTemplateZone(suspect, "living luminos cu balcon"))
      .toBe("Torontalului (2 camere; living luminos cu balcon)");
    expect(fallbackAndreiListingMessage(suspect).continuation).not.toContain("545");
    expect(listingFactsText(suspect)).not.toContain("545 mp");
    // Suprafața reală, cu virgulă românească, intră normal.
    expect(personalizedTemplateZone({ ...suspect, size: 54.5 }, null))
      .toBe("Torontalului (2 camere, 54,5 mp)");
  });

  it("parametrul șablonului Meta e personalizat factual, în limite", () => {
    expect(personalizedTemplateZone(listing, "living luminos cu balcon"))
      .toBe("Iosefin (2 camere, 55 mp; living luminos cu balcon)");
    expect(personalizedTemplateZone({ zone: null, location: null }, null)).toBe("Timișoara");
    const long = personalizedTemplateZone(listing, "x".repeat(200));
    expect(long.length).toBeLessThanOrEqual(110);
    expect(long).not.toMatch(/[\r\n\t]/);
  });
});
