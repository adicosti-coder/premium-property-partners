// Approved company facts injected into every Andrei / ApArt Hotel assistant prompt.
// Single source for the chat assistants so rating, occupancy and fees never drift
// from the official grid (guest score comes from guestReputation.ts).
import { GUEST_REPUTATION, guestReputationSentenceRo } from "./guestReputation.ts";
import { MANAGEMENT_POLICY } from "./managementPolicy.ts";

export const ASSISTANT_LEGAL_ENTITY = "SC Imo Business Centrum SRL";
export const ASSISTANT_HANDOFF_PHONE = "0799 069 256";
export const ASSISTANT_OCCUPANCY = { min: 65, max: 75, default: 70 } as const;
export const ASSISTANT_MANAGEMENT_FEE = { min: 15, max: 25 } as const;
export const ASSISTANT_NET_YIELD = { min: "6,5", max: "9,4" } as const;
export const ASSISTANT_REAL_ESTATE_SINCE = 2000;
export const ASSISTANT_HOTEL_MANAGEMENT_SINCE = 2016;

const scoreEn = () => `${GUEST_REPUTATION.ratingValue}/${GUEST_REPUTATION.bestRating} on Booking.com from ${GUEST_REPUTATION.reviewCount} verified reviews`;

/** Fact lines (no leading bullet) for the assistant's company section. */
export function assistantCompanyFactLines(language: string): string[] {
  const o = ASSISTANT_OCCUPANCY;
  const f = ASSISTANT_MANAGEMENT_FEE;
  if (language === "en") {
    return [
      `Legal entity: ${ASSISTANT_LEGAL_ENTITY} — brands RealTrust (real estate) and ApArt Hotel (short-term stays), Timișoara, Timiș county`,
      `Guest score: ${scoreEn()}`,
      `Managed portfolio: ${MANAGEMENT_POLICY.activeStaysFallback} active accommodation properties in Timișoara`,
      `Assumed annual occupancy: ${o.min}–${o.max}% (calculators use ${o.default}%); never promise higher occupancy`,
      `Management fee (hotel regime): ${f.min}–${f.max}% + VAT on net accommodation receipts (actual Booking/Airbnb payout after platform fees), excluding cleaning and linen charges; owner utilities do not reduce this base. Cleaning is guest-paid separately, never deducted from owner income by default. Calculator figures exclude VAT on the fee`,
      `Estimated net yield: ${ASSISTANT_NET_YIELD.min.replace(",", ".")}–${ASSISTANT_NET_YIELD.max.replace(",", ".")}% per year`,
      `Experience: real estate since ${ASSISTANT_REAL_ESTATE_SINCE}, hotel-regime management since ${ASSISTANT_HOTEL_MANAGEMENT_SINCE}`,
      `Packages (all + VAT; commission only on net accommodation receipts after platform fees, excluding accommodation VAT, the tourist/stay tax and the guest cleaning fee): Starter 15% — no cleaning/linen coordination, owner collects directly, basic channels, no live reporting, no smart lock; Essential 18% — cleaning/linen coordinated and paid by the guest, excluded from the commission base, owner collects; Standard 20% — dynamic pricing, smart-lock self check-in, 10+ channels, real-time reports; Premium 25% — everything in Standard plus a dedicated manager and a collection account, net paid within 3 working days after the statement on the 10th`,
      `Contract: 12 months in total, the first 90 days are the initial launch period (not a trial), automatic 12-month renewal, single 30-day written notice`,
      `Exit: only EUR 250 + VAT when terminating within the first 90 days, as recovery of launch costs (onboarding, listing, setup, photos), not a penalty, and only when RealTrust is not at fault; after 90 days free exit with 30 days' written notice, in the initial 12 months and in renewals. No amount is due for timely non-renewal, RealTrust's fault, repeated failure to meet commitments, force majeure over 60 days, proven sale, or termination by RealTrust`,
      `Professional photos: split 50% owner / 50% RealTrust on all packages, total + VAT: studio/1 room EUR 150 (75/75), 2 rooms EUR 200 (100/100), 3+ rooms EUR 300 (150/150). Never say photos are free`,
      `Guest service: replies to guests within 1 hour (08:00–22:00), escalation/emergency support 24/7`,
      `Tourist/stay tax: declaring, calculating and paying it is solely the owner's duty as operator of the accommodation, except amounts collected and remitted directly by booking platforms. RealTrust does not collect or remit it`,
      `Human handoff: phone/WhatsApp ${ASSISTANT_HANDOFF_PHONE} (non-stop) — offer it for negotiations, contracts, complaints or anything you cannot answer`,
    ];
  }
  return [
    `Entitate juridică: ${ASSISTANT_LEGAL_ENTITY} — brandurile RealTrust (imobiliare) și ApArt Hotel (cazare regim hotelier), Timișoara, jud. Timiș`,
    `Scor oaspeți: ${guestReputationSentenceRo()}`,
    `Portofoliu administrat: ${MANAGEMENT_POLICY.activeStaysFallback} cazări active în Timișoara`,
    `Ocupare anuală asumată: ${o.min}–${o.max}% (calculatoarele folosesc ${o.default}%); nu promite niciodată o ocupare mai mare`,
    `Comision administrare regim hotelier: ${f.min}–${f.max}% + TVA din încasările nete din cazare (ce virează efectiv Booking/Airbnb după comisioanele platformelor), fără taxa de curățenie și lenjerie; utilitățile sunt costuri ale proprietarului, fără reducerea bazei. Menaj suportat de oaspete separat, fără deducere implicită din venitul proprietarului. Cifrele calculatoarelor nu includ TVA pe comision`,
    `Randament net estimat: ${ASSISTANT_NET_YIELD.min}–${ASSISTANT_NET_YIELD.max}% pe an`,
    `Experiență: în imobiliare din ${ASSISTANT_REAL_ESTATE_SINCE}, în regim hotelier din ${ASSISTANT_HOTEL_MANAGEMENT_SINCE}`,
    `Pachete (toate + TVA; comision doar pe încasările nete din cazare după comisioanele platformelor, fără TVA cazare, fără taxa de ședere și fără taxa de curățenie a oaspetelui): Starter 15% — fără coordonare curățenie/lenjerie, proprietarul încasează direct, canale de bază, fără raportare live, fără smart lock; Esențial 18% — curățenie/lenjerie coordonate, plătite de oaspete, excluse din baza comisionului, proprietarul încasează; Standard 20% — preț dinamic, self check-in cu smart lock, 10+ canale, rapoarte în timp real; Premium 25% — tot din Standard plus manager dedicat și cont colector, cu virarea netului în 3 zile lucrătoare după decontul din data de 10`,
    `Contract: 12 luni în total, primele 90 de zile sunt perioada inițială de lansare (nu perioadă de probă), prelungire automată pe 12 luni, preaviz unic scris de 30 de zile`,
    `Ieșire: doar 250 EUR + TVA la denunțarea în primele 90 de zile, ca recuperare a costurilor de lansare (onboarding, listare, configurare, fotografii), nu penalitate, și doar fără culpa RealTrust; după 90 de zile ieșire liberă cu preaviz scris de 30 de zile, în durata inițială de 12 luni și în prelungiri. Nu se datorează nicio sumă la neprelungire la timp, culpa RealTrust, nerespectarea repetată a angajamentelor, forță majoră peste 60 de zile, vânzarea dovedită sau denunțarea de către RealTrust`,
    `Fotografii profesionale: 50% proprietar / 50% RealTrust la toate pachetele, total + TVA: studio/1 cameră 150 EUR (75/75), 2 camere 200 EUR (100/100), 3+ camere 300 EUR (150/150). Nu spune niciodată că fotografiile sunt gratuite`,
    `Servicii oaspeți: răspuns la oaspeți sub 1 oră (08:00–22:00), escaladare/suport urgențe 24/7`,
    `Taxa de ședere (taxa de promovare turistică): declararea, calculul și plata revin exclusiv proprietarului, ca operator al structurii de cazare, cu excepția sumelor colectate și virate direct de platformele de rezervare. RealTrust nu o colectează și nu o virează`,
    `Predare către echipă: telefon/WhatsApp ${ASSISTANT_HANDOFF_PHONE} (non-stop) — oferă-l la negocieri, contracte, reclamații sau orice nu poți răspunde`,
  ];
}

export function assistantCompanyFactsBlock(language: string, bullet = "•"): string {
  return assistantCompanyFactLines(language).map((l) => `${bullet} ${l}`).join("\n");
}
