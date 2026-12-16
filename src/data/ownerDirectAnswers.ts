/**
 * Single source for the 7 direct owner answers (SEO/GEO hub).
 * Feeds /intrebari-frecvente (visible block + FAQPage schema) and
 * scripts/generate-llms.ts. Terms mirror the approved packages and contract:
 * Starter 15%, Esențial 18%, Standard 20%, Premium 25%, all + TVA;
 * photos 50/50; tourist tax exclusively with the owner; yield stays the
 * published 6,5–9,4% range (no cap extension).
 */
import { GUEST_SCORE_RO, GUEST_SCORE_EN, HOST_TRUST } from "../lib/businessFacts";

export interface OwnerDirectAnswer {
  id: string;
  q: string;
  a: string;
  link: string;
  linkLabel: string;
}

export const OWNER_DIRECT_ANSWERS: Record<"ro" | "en", OwnerDirectAnswer[]> = {
  ro: [
    {
      id: "cost-administrare",
      q: "Cât costă administrarea în regim hotelier în Timișoara?",
      a: "La RealTrust, administrarea în regim hotelier în Timișoara costă între 15% și 25% + TVA, în funcție de pachet: Starter 15%, Esențial 18%, Standard 20%, Premium 25%, toate + TVA. Nu există abonament lunar fix: comisionul se aplică doar pe încasările nete din cazare, deci într-o lună fără rezervări nu plătești administrare.",
      link: "/preturi",
      linkLabel: "Vezi pachetele și prețurile",
    },
    {
      id: "ce-include-pachetul",
      q: "Ce include fiecare pachet?",
      a: "Starter 15% + TVA include listarea pe Booking și Airbnb, comunicarea cu oaspeții și raportul lunar, fără coordonarea curățeniei și lenjeriilor. Esențial 18% + TVA adaugă coordonarea curățeniei și lenjeriilor, suportate de oaspete. Standard 20% + TVA adaugă prețuri dinamice, self check-in cu smart lock, listare pe 10+ canale și rapoarte în timp real, iar Premium 25% + TVA adaugă manager dedicat și încasarea în cont colector; la toate pachetele, fotografiile profesionale se plătesc 50% de proprietar și 50% de RealTrust, niciodată incluse integral în comision.",
      link: "/preturi",
      linkLabel: "Compară pachetele",
    },
    {
      id: "calcul-comision",
      q: "Cum se calculează comisionul?",
      a: "Comisionul se calculează procentual din încasările nete din cazare: sumele efectiv încasate după comisioanele platformelor de rezervare, fără TVA pe cazare și fără taxa de curățenie plătită de oaspete. Utilitățile, costuri ale proprietarului, nu reduc baza comisionului.",
      link: "/preturi",
      linkLabel: "Exemplu de calcul",
    },
    {
      id: "iesire-contract",
      q: "Când poate ieși proprietarul?",
      a: "Contractul este de 12 luni în total: primele 90 de zile perioadă inițială de lansare, apoi 9 luni, cu prelungire automată pentru perioade de 12 luni. În primele 90 de zile, ieșirea fără vina RealTrust costă 250 € + TVA, sumă fixă de recuperare a costurilor de lansare, nu penalitate; după 90 de zile, ieșirea este gratuită, cu preaviz scris de 30 de zile.",
      link: "/pentru-proprietari",
      linkLabel: "Termenii pe scurt",
    },
    {
      id: "curatenie-utilitati-taxa",
      q: "Cine plătește curățenia, utilitățile și taxa de ședere?",
      a: "Curățenia și lenjeria sunt suportate de oaspete, ca taxă separată, în afara bazei comisionului; coordonarea lor e inclusă de la pachetul Esențial în sus, nu la Starter. Utilitățile le plătește proprietarul. Taxa de ședere (taxa de promovare turistică) se declară, se calculează și se plătește exclusiv de proprietar, ca operator al structurii de cazare, cu excepția sumelor colectate și virate direct de platformele de rezervare; RealTrust nu o colectează și nu o virează.",
      link: "/pentru-proprietari",
      linkLabel: "Detalii pentru proprietari",
    },
    {
      id: "randament-ipoteze",
      q: "Ce randament pot obține, cu ce ipoteze?",
      a: "Randamentul net estimat este 6,5–9,4% pe an, ca estimare, nu garanție, calculat la o ocupare medie anuală asumată de 65–75% (70% în calculatoare), după comisionul de administrare și costurile reale de operare. Rezultatul depinde de zonă, dotări și preț de achiziție; scenariul pentru apartamentul tău se verifică în calculatorul de randament.",
      link: "/calculator-randament",
      linkLabel: "Calculează randamentul",
    },
    {
      id: "propriu-sau-firma",
      q: "Administrare proprie sau firmă?",
      a: `Singur, economisești comisionul, dar administrarea unui apartament în regim hotelier ia 20–40 de ore pe lună: mesaje, check-in, curățenie, prețuri. Cu RealTrust, care administrează ${HOST_TRUST.managedProperties} proprietăți în Timișoara, cu scor de gazdă ${GUEST_SCORE_RO}/10 pe Booking.com din ${HOST_TRUST.bookingReviews} de recenzii și Superhost pe Airbnb, operarea zilnică e preluată integral, în funcție de pachet, iar tu primești raportul și încasările.`,
      link: "/pentru-proprietari",
      linkLabel: "Servicii pentru proprietari",
    },
  ],
  en: [
    {
      id: "cost-administrare",
      q: "How much does short-term rental management cost in Timișoara?",
      a: "At RealTrust, short-term rental management in Timișoara costs between 15% and 25% + VAT, depending on the package: Starter 15%, Essential 18%, Standard 20%, Premium 25%, all + VAT. There is no fixed monthly subscription: the fee applies only to net accommodation receipts, so in a month without bookings you pay no management fee.",
      link: "/preturi",
      linkLabel: "See packages and pricing",
    },
    {
      id: "ce-include-pachetul",
      q: "What does each package include?",
      a: "Starter 15% + VAT includes listing on Booking and Airbnb, guest communication and the monthly report, without cleaning and linen coordination. Essential 18% + VAT adds cleaning and linen coordination, paid by the guest. Standard 20% + VAT adds dynamic pricing, smart-lock self check-in, listing on 10+ channels and real-time reports, while Premium 25% + VAT adds a dedicated manager and collection through a collector account; at every package, professional photography is paid 50% by the owner and 50% by RealTrust, never fully included in the fee.",
      link: "/preturi",
      linkLabel: "Compare packages",
    },
    {
      id: "calcul-comision",
      q: "How is the management fee calculated?",
      a: "The fee is a percentage of net accommodation receipts: the amounts actually received after booking-platform commissions, excluding accommodation VAT and the guest-paid cleaning fee. Utilities, an owner cost, do not reduce the fee base.",
      link: "/preturi",
      linkLabel: "Worked example",
    },
    {
      id: "iesire-contract",
      q: "When can the owner exit?",
      a: "The contract runs 12 months in total: the first 90 days are the initial launch period, followed by 9 months, with automatic renewal for 12-month periods. Within the first 90 days, exiting without RealTrust's fault costs €250 + VAT, a fixed launch-cost recovery amount, not a penalty; after 90 days, exit is free, with 30 days' written notice.",
      link: "/pentru-proprietari",
      linkLabel: "Terms in brief",
    },
    {
      id: "curatenie-utilitati-taxa",
      q: "Who pays for cleaning, utilities and the tourist tax?",
      a: "Cleaning and linen are paid by the guest, as a separate fee outside the fee base; their coordination is included from the Essential package upwards, not at Starter. Utilities are paid by the owner. The tourist tax (tourism promotion tax) is declared, calculated and paid exclusively by the owner, as operator of the accommodation unit, except for amounts collected and remitted directly by booking platforms; RealTrust does not collect or remit it.",
      link: "/pentru-proprietari",
      linkLabel: "Details for owners",
    },
    {
      id: "randament-ipoteze",
      q: "What yield can I expect, under what assumptions?",
      a: "The estimated net yield is 6.5–9.4% per year, as an estimate, not a guarantee, calculated at an assumed average annual occupancy of 65–75% (70% in the calculators), after the management fee and real operating costs. The result depends on area, fittings and purchase price; check your apartment's scenario in the yield calculator.",
      link: "/calculator-randament",
      linkLabel: "Calculate your yield",
    },
    {
      id: "propriu-sau-firma",
      q: "Manage it yourself or hire a firm?",
      a: `On your own you save the fee, but running a short-term rental apartment takes 20–40 hours a month: messages, check-in, cleaning, pricing. With RealTrust, which manages ${HOST_TRUST.managedProperties} properties in Timișoara, with a Booking.com host score of ${GUEST_SCORE_EN}/10 from ${HOST_TRUST.bookingReviews} reviews and Airbnb Superhost status, day-to-day operation is handled for you, depending on the package, and you receive the report and the receipts.`,
      link: "/pentru-proprietari",
      linkLabel: "Services for owners",
    },
  ],
};
