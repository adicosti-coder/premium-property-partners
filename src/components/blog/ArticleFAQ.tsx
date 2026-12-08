import { useLanguage } from "@/i18n/LanguageContext";
import { useRegisterFAQs } from "@/hooks/useFAQSchema";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { HelpCircle } from "lucide-react";

/**
 * FAQ block for blog articles.
 * Priority order:
 *   1. Custom items stored in `blog_articles.faq_items` (per-article, DB-driven)
 *   2. Category-specific default FAQ
 *   3. Generic default FAQ
 *
 * Emits FAQPage microdata for Google + AI search snippets via useRegisterFAQs.
 */

interface FAQEntry {
  question: string;
  answer: string;
}

interface DbFaqItem {
  question?: string;
  answer?: string;
  q?: string;
  a?: string;
  question_en?: string;
  answer_en?: string;
  q_en?: string;
  a_en?: string;
}

interface ArticleFAQProps {
  category: string;
  articleTitle: string;
  /** Curated FAQ items from `blog_articles.faq_items` — take priority when present. */
  customFaqs?: DbFaqItem[] | null;
}

const faqData: Record<string, { ro: { q: string; a: string }[]; en: { q: string; a: string }[] }> = {
  "Management": {
    ro: [
      { q: "Cât costă administrarea unui apartament în regim hotelier?", a: "Comisionul este de 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), fără costuri ascunse. Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului. Modelul bazat pe comision ne motivează să maximizăm gradul de ocupare." },
      { q: "Ce platforme de rezervare folosiți?", a: "Listăm proprietățile pe Airbnb, Booking.com, Expedia și pe site-ul propriu. Multi-channel distribution maximizează vizibilitatea și ocuparea." },
      { q: "Cum funcționează check-in-ul pentru oaspeți?", a: "Folosim self check-in cu smart lock — oaspeții primesc codul automat pe WhatsApp. Nu este nevoie de prezență fizică." },
    ],
    en: [
      { q: "How much does short-term rental management cost?", a: "The fee is 15–25% + VAT of net receipts (actual Booking/Airbnb payout), with no hidden costs. Owner utilities do not reduce the commission base. Our commission-based model motivates us to maximize occupancy." },
      { q: "What booking platforms do you use?", a: "We list properties on Airbnb, Booking.com, Expedia, and our own website. Multi-channel distribution maximizes visibility and occupancy." },
      { q: "How does guest check-in work?", a: "We use self check-in with smart locks — guests receive the code automatically via WhatsApp. No physical presence needed." },
    ],
  },
  "Investiții": {
    ro: [
      { q: "Ce randament pot obține dintr-un apartament în Timișoara?", a: "Randamentul net estimat este de 6,5–9,4% pe an pentru proprietățile administrate profesional, la o ocupare anuală asumată de 65–75% (70% în calcule)." },
      { q: "Merită să investesc în regim hotelier vs. chirie pe termen lung?", a: "Da, regimul hotelier are un randament net estimat de 6,5–9,4% pe an, deși implică management activ — pe care noi îl oferim." },
      { q: "Care sunt costurile ascunse ale investiției?", a: "Transparența este cheia: comision management 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb). Comisioanele platformelor sunt reținute înainte de virare; utilitățile și mentenanța sunt costuri ale proprietarului și nu reduc baza comisionului. Toate sunt detaliate în rapoartele lunare." },
    ],
    en: [
      { q: "What return can I expect from an apartment in Timișoara?", a: "Estimated net yield is 6.5–9.4% per year for professionally managed properties, at an assumed annual occupancy of 65–75% (70% in calculations)." },
      { q: "Is short-term rental worth it vs. long-term lease?", a: "Yes, short-term rental has an estimated net yield of 6.5–9.4% per year, though it requires active management — which we provide." },
      { q: "What are the hidden costs of investing?", a: "Transparency is key: 15–25% + VAT management fee, 15-23% platform commissions, utilities, periodic maintenance. All detailed in monthly reports." },
    ],
  },
  "Financiar": {
    ro: [
      { q: "Ce taxe plătesc pentru veniturile din regim hotelier?", a: "Veniturile se impozitează conform regimului fiscal ales (PFA, SRL sau impozit pe venit). Recomandăm consultarea unui contabil specializat." },
      { q: "Cum primesc banii din închiriere?", a: "Plățile sunt virate direct în contul proprietarului, lunar, însoțite de un raport financiar detaliat cu toate veniturile și cheltuielile." },
    ],
    en: [
      { q: "What taxes do I pay on short-term rental income?", a: "Income is taxed according to your chosen fiscal regime (self-employed, LLC, or income tax). We recommend consulting a specialized accountant." },
      { q: "How do I receive rental payments?", a: "Payments are transferred directly to the owner's account monthly, accompanied by a detailed financial report with all revenues and expenses." },
    ],
  },
};

const defaultFaq = {
  ro: [
    { q: "Ce face RealTrust diferit de alți administratori?", a: "Oferim transparență totală, tehnologie avansată (smart locks, pricing dinamic), echipă dedicată și o ocupare anuală asumată de 65–75%." },
    { q: "Cât durează procesul de onboarding?", a: "Procesul complet de listare a unei proprietăți noi durează 5-7 zile lucrătoare, incluzând ședința foto, configurarea listărilor și verificarea echipamentelor." },
    { q: "Pot folosi apartamentul personal în timpul anului?", a: "Absolut! Poți bloca oricâte perioade dorești pentru uz personal. Flexibilitatea este un principiu fundamental al colaborării noastre." },
  ],
  en: [
    { q: "What makes RealTrust different from other managers?", a: "We offer full transparency, advanced technology (smart locks, dynamic pricing), a dedicated team, and a 65–75% assumed annual occupancy." },
    { q: "How long does the onboarding process take?", a: "The complete listing process takes 5-7 business days, including photo session, listing setup, and equipment verification." },
    { q: "Can I use my apartment personally during the year?", a: "Absolutely! You can block any periods you wish for personal use. Flexibility is a core principle of our collaboration." },
  ],
};

const normalizeCustomFaqs = (raw: DbFaqItem[] | null | undefined, lang: "ro" | "en"): FAQEntry[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item) return null;
      const q = lang === "en"
        ? (item.question_en || item.q_en || item.question || item.q || "")
        : (item.question || item.q || "");
      const a = lang === "en"
        ? (item.answer_en || item.a_en || item.answer || item.a || "")
        : (item.answer || item.a || "");
      const question = String(q).trim();
      const answer = String(a).trim();
      if (!question || !answer) return null;
      return { question, answer };
    })
    .filter((v): v is FAQEntry => v !== null)
    .slice(0, 12);
};

const ArticleFAQ = ({ category, articleTitle, customFaqs }: ArticleFAQProps) => {
  const { language } = useLanguage();
  const lang = language === "en" ? "en" : "ro";

  const custom = normalizeCustomFaqs(customFaqs, lang);
  const items: FAQEntry[] = custom.length > 0
    ? custom
    : (faqData[category]?.[lang] || defaultFaq[lang]).map((it) => ({ question: it.q, answer: it.a }));

  // Register FAQ items via centralized context (drives FAQPage JSON-LD in <head>)
  useRegisterFAQs("article-faq", items);

  return (
    <section className="my-10 p-6 rounded-xl border border-border bg-muted/20">
      <div className="flex items-center gap-2 mb-4">
        <HelpCircle className="w-5 h-5 text-primary" />
        <h2 className="text-xl font-serif font-semibold">
          {lang === "ro" ? "Întrebări frecvente" : "Frequently Asked Questions"}
        </h2>
      </div>
      <Accordion type="single" collapsible className="w-full">
        {items.map((item, i) => (
          <AccordionItem key={i} value={`article-faq-${i}`}>
            <AccordionTrigger className="text-left text-sm">
              {item.question}
            </AccordionTrigger>
            <AccordionContent>
              <p className="text-sm text-muted-foreground whitespace-pre-line">{item.answer}</p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
};

export default ArticleFAQ;
