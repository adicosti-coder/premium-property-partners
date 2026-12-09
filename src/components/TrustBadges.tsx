import { useLanguage } from "@/i18n/LanguageContext";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";
import { MANAGEMENT_POLICY } from "@/lib/managementPolicy";
import { 
  FileCheck, 
  Calendar, 
  ShieldCheck,
  CheckCircle2
} from "lucide-react";

const TrustBadges = () => {
  const { language } = useLanguage();
  const animation = useScrollAnimation({ threshold: 0.1 });

  const badges = language === 'ro' ? [
    {
      icon: FileCheck,
      title: `${MANAGEMENT_POLICY.contractMonths} luni total: ${MANAGEMENT_POLICY.launchDays} zile lansare, apoi ${MANAGEMENT_POLICY.postLaunchMonths} luni`,
      subtitle: `Prelungire automată anuală`,
      description: `Contract de ${MANAGEMENT_POLICY.contractMonths} luni în total: ${MANAGEMENT_POLICY.launchDays} zile lansare inițială, apoi ${MANAGEMENT_POLICY.postLaunchMonths} luni; prelungire automată pentru perioade de ${MANAGEMENT_POLICY.renewalMonths} luni. Perioada de lansare nu este o perioadă de probă.`,
      color: "from-emerald-500 to-green-600"
    },
    {
      icon: Calendar,
      title: "Reziliere cu preaviz",
      subtitle: `Preaviz ${MANAGEMENT_POLICY.noticeDays} zile`,
      description: `Preaviz scris ${MANAGEMENT_POLICY.noticeDays} de zile; neprelungirea notificată cu cel puțin ${MANAGEMENT_POLICY.noticeDays} de zile înainte nu atrage nicio taxă`,
      color: "from-blue-500 to-indigo-600"
    },
    {
      icon: ShieldCheck,
      title: "Verificare Oaspeți",
      subtitle: "Securitate maximă",
      description: "Fiecare oaspete este verificat și înregistrat legal",
      color: "from-amber-500 to-orange-600"
    }
  ] : [
    {
      icon: FileCheck,
      title: `${MANAGEMENT_POLICY.contractMonths} months total: ${MANAGEMENT_POLICY.launchDays}-day launch, then ${MANAGEMENT_POLICY.postLaunchMonths} months`,
      subtitle: `Automatic annual renewal`,
      description: `${MANAGEMENT_POLICY.contractMonths}-month contract in total: the first ${MANAGEMENT_POLICY.launchDays} days initial launch, then ${MANAGEMENT_POLICY.postLaunchMonths} months, with automatic renewal for ${MANAGEMENT_POLICY.renewalMonths}-month periods. The launch period is not a trial period.`,
      color: "from-emerald-500 to-green-600"
    },
    {
      icon: Calendar,
      title: "Termination with notice",
      subtitle: `${MANAGEMENT_POLICY.noticeDays}-day notice`,
      description: `${MANAGEMENT_POLICY.noticeDays} days' written notice; non-renewal notified at least ${MANAGEMENT_POLICY.noticeDays} days in advance carries no fee`,
      color: "from-blue-500 to-indigo-600"
    },
    {
      icon: ShieldCheck,
      title: "Guest Verification",
      subtitle: "Maximum security",
      description: "Every guest is verified and legally registered",
      color: "from-amber-500 to-orange-600"
    }
  ];

  return (
    <section className="py-12 bg-gradient-to-r from-muted/50 via-background to-muted/50 border-y border-border/50">
      <div 
        ref={animation.ref}
        className={`container mx-auto px-4 transition-all duration-700 ${
          animation.isVisible 
            ? 'opacity-100 translate-y-0' 
            : 'opacity-0 translate-y-8'
        }`}
      >
        <div className="grid md:grid-cols-3 gap-6 lg:gap-8">
          {badges.map((badge, index) => (
            <div 
              key={index}
              className="group relative bg-card border border-border/50 rounded-2xl p-6 hover:border-primary/30 hover:shadow-lg transition-all duration-300"
              style={{ transitionDelay: `${index * 100}ms` }}
            >
              {/* Gradient accent line */}
              <div className={`absolute top-0 left-6 right-6 h-1 bg-gradient-to-r ${badge.color} rounded-b-full opacity-80`} />
              
              <div className="flex items-start gap-4">
                {/* Icon */}
                <div className={`w-14 h-14 rounded-xl bg-gradient-to-br ${badge.color} flex items-center justify-center shrink-0 shadow-lg group-hover:scale-110 transition-transform duration-300`}>
                  <badge.icon className="w-7 h-7 text-white" />
                </div>
                
                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-bold text-lg">{badge.title}</h3>
                    <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
                  </div>
                  <p className="text-primary font-semibold text-sm mb-2">
                    {badge.subtitle}
                  </p>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {badge.description}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Bottom message */}
        <p className="text-center text-sm text-muted-foreground mt-8">
          {language === 'ro' 
            ? '✨ Transparență și încredere — valorile noastre fundamentale' 
            : '✨ Transparency and trust — our core values'}
        </p>
      </div>
    </section>
  );
};

export default TrustBadges;
