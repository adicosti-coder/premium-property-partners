import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useLanguage } from "@/i18n/LanguageContext";
import { MANAGEMENT_POLICY as P } from "@/lib/managementPolicy";

import { professionalPhotoPricingText } from "@/lib/professionalPhotoPricing";

import { ownerPackageSummary, guestServiceText } from "@/lib/ownerPackagePolicy";
import { contractTermsText } from "@/lib/managementPolicy";

const pct = (n: number) => `${Math.round(n * 100)}%`;

const COPY = {
  ro: {
    title: "Termeni pe scurt",
    packages: [
      { name: `Starter ${pct(P.commissionMin)}`, text: `${ownerPackageSummary.ro.starter} Factură în ${P.invoicePaymentWorkingDays} zile lucrătoare; decont până pe ${P.statementDay}.` },
      { name: "Esențial 18%", text: `${ownerPackageSummary.ro.essential} Factură în ${P.invoicePaymentWorkingDays} zile lucrătoare; decont până pe ${P.statementDay}.` },
      { name: `Standard ${pct(P.commissionDefault)}`, text: `${ownerPackageSummary.ro.standard} Factură în ${P.invoicePaymentWorkingDays} zile lucrătoare; decont până pe ${P.statementDay}.` },
      { name: `Premium ${pct(P.commissionMax)}`, text: `${ownerPackageSummary.ro.premium}` },
    ],
    allLabel: "La toate",
    all: `${contractTermsText.ro.duration} ${contractTermsText.ro.exit} Comision aplicat exclusiv la încasările nete din cazare, fără taxa de curățenie și lenjerie. * Curățenie: dublu pentru zilele declarate sărbători legale de către Guvern. ${guestServiceText.ro}.`,
    note: "Modelul complet de contract este disponibil la cerere, versiunea semnată prevalează.",
  },
  en: {
    title: "Terms at a glance",
    packages: [
      { name: `Starter ${pct(P.commissionMin)}`, text: `${ownerPackageSummary.en.starter} Invoice paid within ${P.invoicePaymentWorkingDays} working days; statement by the ${P.statementDay}th.` },
      { name: "Essential 18%", text: `${ownerPackageSummary.en.essential} Invoice paid within ${P.invoicePaymentWorkingDays} working days; statement by the ${P.statementDay}th.` },
      { name: `Standard ${pct(P.commissionDefault)}`, text: `${ownerPackageSummary.en.standard} Invoice paid within ${P.invoicePaymentWorkingDays} working days; statement by the ${P.statementDay}th.` },
      { name: `Premium ${pct(P.commissionMax)}`, text: `${ownerPackageSummary.en.premium}` },
    ],
    allLabel: "All packages",
    all: `${contractTermsText.en.duration} ${contractTermsText.en.exit} Commission applies exclusively to net accommodation receipts, excluding cleaning and linen fees. ${guestServiceText.en}.`,
    note: "The full contract template is available on request; the signed version prevails.",
  },
} as const;

export default function OwnerShortTerms() {
  const { language } = useLanguage();
  const t = COPY[language === "en" ? "en" : "ro"];
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== "#termeni-pe-scurt") return;
    const id = window.setTimeout(() => document.getElementById("termeni-pe-scurt")?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(id);
  }, [hash]);
  return (
    <section id="termeni-pe-scurt" className="py-16 bg-background scroll-mt-28" aria-labelledby="termeni-pe-scurt-title">
      <div className="container mx-auto px-4 max-w-4xl">
        <h2 id="termeni-pe-scurt-title" className="text-2xl md:text-3xl font-bold text-foreground mb-6 text-center">{t.title}</h2>
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-left text-sm md:text-base">
            <tbody>
              {t.packages.map((p) => (
                <tr key={p.name} className="border-b border-border align-top">
                  <th scope="row" className="p-4 font-semibold text-foreground whitespace-nowrap">{p.name} + {language === "en" ? "VAT" : "TVA"}</th>
                  <td className="p-4 text-muted-foreground">{p.text}</td>
                </tr>
              ))}
              <tr className="align-top bg-muted/40">
                <th scope="row" className="p-4 font-semibold text-foreground whitespace-nowrap">{t.allLabel}</th>
                <td className="p-4 text-muted-foreground">{t.all}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">{language === "en" ? "Professional photography: " : "Fotografii profesionale: "}{professionalPhotoPricingText(language === "en" ? "en" : "ro")}</p>
        <p className="mt-4 text-sm text-muted-foreground text-center">{t.note}</p>
      </div>
    </section>
  );
}
