import { Award, Star, ShieldCheck } from "lucide-react";
import { GUEST_SCORE_RO, realEstateSinceLabel } from "@/lib/businessFacts";
import { useLanguage } from "@/i18n/LanguageContext";

/** Three compact proof points (experience, guest rating, launch period) under the homepage hero. Static, no data fetching. */
const HomeSocialProofStrip = () => {
  const { language } = useLanguage();
  const ro = language !== "en";
  const items = [
    { Icon: Award, title: realEstateSinceLabel(language), text: ro ? "Experiență neîntreruptă în Timișoara: intermediere, investiții, administrare și regim hotelier." : "Uninterrupted experience in Timișoara: brokerage, investments, management and short-stay rentals." },
    { Icon: Star, title: `${GUEST_SCORE_RO}/10 Booking · 4,9/5 Airbnb`, text: ro ? "Evaluarea oaspeților noștri." : "Our guests' rating." },
    { Icon: ShieldCheck, title: ro ? "90 de zile lansare + 12 luni" : "90-day launch + 12 months", text: ro ? "Lansare fermă, apoi prelungire automată anuală; taxe de ieșire plafonate." : "Firm launch, then automatic annual renewal; capped exit fees." },
  ];
  return (
    <section aria-label={ro ? "De ce RealTrust" : "Why RealTrust"} className="border-b border-border bg-background">
      <ul className="container mx-auto grid grid-cols-1 gap-2 px-4 py-4 sm:grid-cols-3 sm:gap-4 md:py-5">
        {items.map(({ Icon, title, text }) => (
          <li key={title} className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5">
            <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <p className="text-sm leading-snug text-muted-foreground">
              <strong className="block font-semibold text-foreground">{title}</strong> {text}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default HomeSocialProofStrip;
