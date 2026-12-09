import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CaseStudyData } from "@/data/caseStudies/types";

type Lang = "ro" | "en";

const T = {
  ro: {
    example: "Exemplu", caseStudy: "Studiu de caz", area: "Zonă", period: "Perioadă",
    beforeAfter: "Înainte și după", before: "Înainte", after: "După",
    results: "Rezultate", occupancy: "Ocupare", rate: "Tarif pe noapte",
    net: "Venit net lunar", yield: "Randament net", estNote: "Cifre estimate, nu garantate.",
    changes: "Ce am schimbat", testimonial: "Părerea proprietarului",
    ctaTitle: "Vrei o analiză pentru apartamentul tău?",
    ctaText: "Primești o estimare gratuită, fără obligații.", cta: "Cere analiza gratuită",
  },
  en: {
    example: "Example", caseStudy: "Case study", area: "Area", period: "Period",
    beforeAfter: "Before and after", before: "Before", after: "After",
    results: "Results", occupancy: "Occupancy", rate: "Nightly rate",
    net: "Monthly net income", yield: "Net yield", estNote: "Estimated figures, not guaranteed.",
    changes: "What we changed", testimonial: "Owner's view",
    ctaTitle: "Want an analysis for your apartment?",
    ctaText: "Get a free estimate, no obligations.", cta: "Request the free analysis",
  },
};

export default function CaseStudyTemplate({ data, lang }: { data: CaseStudyData; lang: Lang }) {
  const t = T[lang];
  return (
    <article className="container mx-auto max-w-4xl px-4 py-16 space-y-10">
      <header className="space-y-3">
        <div className="flex gap-2">
          <Badge variant="secondary">{t.caseStudy}</Badge>
          {data.isExample && <Badge className="bg-[#D4AF37] text-black hover:bg-[#D4AF37]">{t.example}</Badge>}
        </div>
        <h1 className="text-3xl md:text-4xl font-bold">{data.propertyType[lang]}</h1>
        <p className="text-muted-foreground">{t.area}: {data.area[lang]} · {t.period}: {data.period[lang]}</p>
      </header>

      <section aria-labelledby="cs-ba">
        <h2 id="cs-ba" className="text-2xl font-semibold mb-4">{t.beforeAfter}</h2>
        <div className="grid md:grid-cols-2 gap-4">
          <Card><CardHeader><CardTitle>{t.before}: {data.before.label[lang]}</CardTitle></CardHeader>
            <CardContent className="space-y-2"><p className="text-2xl font-bold">{data.before.monthlyIncome}</p><p className="text-muted-foreground">{data.before.notes[lang]}</p></CardContent></Card>
          <Card className="border-[#D4AF37]"><CardHeader><CardTitle>{t.after}: {data.after.label[lang]}</CardTitle></CardHeader>
            <CardContent className="space-y-2"><p className="text-2xl font-bold">{data.after.monthlyNetIncome}</p><p className="text-muted-foreground">{data.after.notes[lang]}</p></CardContent></Card>
        </div>
      </section>

      <section aria-labelledby="cs-res">
        <h2 id="cs-res" className="text-2xl font-semibold mb-4">{t.results}</h2>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[[t.occupancy, data.occupancy], [t.rate, data.nightlyRateRange], [t.net, data.monthlyNetIncome], [t.yield, data.netYield]].map(([k, v]) => (
            <div key={k} className="rounded-lg border p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="text-xl font-bold">{v}</dd></div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground mt-2">{t.estNote}</p>
      </section>

      <section aria-labelledby="cs-ch">
        <h2 id="cs-ch" className="text-2xl font-semibold mb-4">{t.changes}</h2>
        <ul className="grid md:grid-cols-2 gap-4">
          {data.changes.map((c) => (
            <li key={c.title.en} className="rounded-lg border p-4"><p className="font-semibold">{c.title[lang]}</p><p className="text-muted-foreground">{c.description[lang]}</p></li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cs-t">
        <h2 id="cs-t" className="text-2xl font-semibold mb-4">{t.testimonial}</h2>
        <blockquote className="border-l-4 border-[#D4AF37] pl-4 italic">„{data.testimonial.quote[lang]}”
          <footer className="not-italic text-sm text-muted-foreground mt-2">— {data.testimonial.attribution[lang]}</footer></blockquote>
      </section>

      <section className="rounded-xl bg-primary text-primary-foreground p-8 text-center space-y-3">
        <h2 className="text-2xl font-semibold">{t.ctaTitle}</h2>
        <p>{t.ctaText}</p>
        <Button asChild size="lg" variant="secondary" className="min-h-12"><Link to="/pentru-proprietari">{t.cta}</Link></Button>
      </section>
    </article>
  );
}
