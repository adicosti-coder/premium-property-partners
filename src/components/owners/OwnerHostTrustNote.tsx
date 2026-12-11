import { Star } from "lucide-react";
import { hostTrustSentence, hostTrustUpdatedLabel } from "@/lib/businessFacts";
import { useLanguage } from "@/i18n/LanguageContext";

/** Host-score trust line shown above „Termeni pe scurt”. Figures come from businessFacts. */
const OwnerHostTrustNote = () => {
  const { language } = useLanguage();
  return (
    <section aria-label={language === "en" ? "Host reputation" : "Reputația ca gazdă"} className="bg-background">
      <div className="container mx-auto px-4 pt-10">
        <div className="mx-auto flex max-w-4xl items-start gap-3 rounded-2xl border border-[#D4AF37]/40 bg-card px-5 py-4 shadow-sm">
          <Star className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-foreground md:text-base">
            {hostTrustSentence(language)}{" "}
            <span className="text-xs text-muted-foreground">({hostTrustUpdatedLabel(language)})</span>
          </p>
        </div>
      </div>
    </section>
  );
};

export default OwnerHostTrustNote;
