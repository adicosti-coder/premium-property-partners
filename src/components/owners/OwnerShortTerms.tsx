import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useLanguage } from "@/i18n/LanguageContext";
import { MANAGEMENT_POLICY as P } from "@/lib/managementPolicy";

import { professionalPhotoPricingText } from "@/lib/professionalPhotoPricing";

const pct = (n: number) => `${Math.round(n * 100)}%`;

const COPY = {
  ro: {
    title: "Termeni pe scurt",
    packages: [
      { name: `Premium ${pct(P.commissionMax)}`, text: `încasare în cont colector, net virat în ${P.premiumPayoutWorkingDays} zile lucrătoare după decontul de pe ${P.statementDay}, curățenie și lenjerii coordonate (suportate de oaspete), manager dedicat, fotografii profesionale plătite 50% de proprietar și 50% de RealTrust.` },
      { name: `Standard ${pct(P.commissionDefault)}`, text: `încasare la proprietar, factură în ${P.invoicePaymentWorkingDays} zile lucrătoare, curățenie și lenjerii coordonate (suportate de oaspete), fără manager dedicat, fotografii profesionale plătite 50% de proprietar și 50% de RealTrust.` },
      { name: "Esențial 18%", text: `fotografii profesionale de bază plătite 50% de proprietar și 50% de RealTrust, curățenie și lenjerii coordonate (suportate de oaspete, în afara bazei comisionului), fără manager dedicat, încasare la proprietar, care emite documentele oaspeților, factură în ${P.invoicePaymentWorkingDays} zile lucrătoare, decont până pe ${P.statementDay}.` },
      { name: `Starter ${pct(P.commissionMin)}`, text: `încasare la proprietar, factură în ${P.invoicePaymentWorkingDays} zile lucrătoare, curățenia și lenjeriile rămân la proprietar, fotografii profesionale plătite 50% de proprietar și 50% de RealTrust.` },
    ],
    allLabel: "La toate",
    all: `perioadă de lansare ${P.launchDays} de zile, apoi ${P.contractMonths} luni, preaviz ${P.noticeDays} de zile, ieșire plafonată la ${P.exitFeeCapMonths} comisioane lunare, comision aplicat exclusiv la încasările nete din cazare, răspuns la oaspeți sub 1 oră (08:00–22:00).`,
    note: "Modelul complet de contract este disponibil la cerere, versiunea semnată prevalează.",
  },
  en: {
    title: "Terms at a glance",
    packages: [
      { name: `Premium ${pct(P.commissionMax)}`, text: `payments collected into a collection account, net paid out within ${P.premiumPayoutWorkingDays} working days after the statement issued by the ${P.statementDay}th, cleaning and linen coordinated (paid by the guest), dedicated manager, professional photos paid 50% by the owner and 50% by RealTrust.` },
      { name: `Standard ${pct(P.commissionDefault)}`, text: `payments collected by the owner, invoice paid within ${P.invoicePaymentWorkingDays} working days, cleaning and linen coordinated (paid by the guest), no dedicated manager, professional photos paid 50% by the owner and 50% by RealTrust.` },
      { name: "Essential 18%", text: `basic professional photos paid 50% by the owner and 50% by RealTrust, cleaning and linen coordinated (paid by the guest, excluded from the commission base), no dedicated manager, payments collected by the owner, who issues the guest documents, invoice paid within ${P.invoicePaymentWorkingDays} working days, statement by the ${P.statementDay}th.` },
      { name: `Starter ${pct(P.commissionMin)}`, text: `payments collected by the owner, invoice paid within ${P.invoicePaymentWorkingDays} working days, cleaning and linen remain with the owner, professional photos paid 50% by the owner and 50% by RealTrust.` },
    ],
    allLabel: "All packages",
    all: `${P.launchDays}-day launch period, then ${P.contractMonths} months, ${P.noticeDays} days' notice, exit capped at ${P.exitFeeCapMonths} monthly commissions, commission applied exclusively to net accommodation receipts, guest response under 1 hour (08:00–22:00).`,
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
