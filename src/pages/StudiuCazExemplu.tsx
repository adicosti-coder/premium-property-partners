import { lazy, Suspense } from "react";
import SEOHead from "@/components/SEOHead";
import CaseStudyTemplate from "@/components/caseStudy/CaseStudyTemplate";
import { exampleCaseStudy } from "@/data/caseStudies/example";
import { useLanguage } from "@/i18n/LanguageContext";

const Header = lazy(() => import("@/components/Header"));
const Footer = lazy(() => import("@/components/Footer"));

/** Preview of the case study template with placeholders only. Not in menus, noindex. */
export default function StudiuCazExemplu() {
  const { language } = useLanguage();
  const lang = language === "en" ? "en" : "ro";
  return (
    <div className="min-h-screen bg-background">
      <SEOHead title="Studiu de caz — Exemplu | RealTrust" description="Șablon de studiu de caz cu valori de completat." url="https://realtrust.ro/studiu-de-caz-exemplu" noIndex />
      <Suspense fallback={null}><Header /></Suspense>
      <main className="pt-16"><CaseStudyTemplate data={exampleCaseStudy} lang={lang} /></main>
      <Suspense fallback={null}><Footer /></Suspense>
    </div>
  );
}
