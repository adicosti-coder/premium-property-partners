import { FileText } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { MANAGEMENT_POLICY } from "@/lib/managementPolicy";
import { OWNER_CASE_STUDY, OWNER_FOUNDER_MEDIA, isPublishableCaseStudy, isPublishableFounderMedia } from "@/lib/ownerAdsProof";

const OwnerAdsTrust = ({ english }: { english: boolean }) => {
  const t = (ro: string, en: string) => english ? en : ro;
  const fmt = (n: number) => Math.round(n).toLocaleString(english ? "en-GB" : "ro-RO");
  const study = isPublishableCaseStudy(OWNER_CASE_STUDY) ? OWNER_CASE_STUDY : null;
  const founder = isPublishableFounderMedia(OWNER_FOUNDER_MEDIA) ? OWNER_FOUNDER_MEDIA : null;
  const report = [
    t("Încasări pe canal: Booking, Airbnb și rezervări directe", "Revenue by channel: Booking, Airbnb and direct bookings"),
    t("Costuri: comisioane canale, utilități, menaj și administrare", "Costs: channel fees, utilities, cleaning and management"),
    t("Ocupare și nopți vândute în luna respectivă", "Occupancy and nights sold that month"),
    t("Venitul tău net, cu decont până pe 10 ale lunii următoare", "Your net income, with a statement by the 10th of the following month"),
    t("Cheltuielile de peste 100 € apar doar după aprobarea ta", "Expenses above €100 only after your approval"),
  ];
  const faq = [
    { q: t("Cine plătește dacă se strică ceva?", "Who pays if something breaks?"), a: t("Daunele produse de oaspeți sunt acoperite pe trei niveluri: garanția oaspetelui și politica platformei, polița de răspundere civilă a administrării, apoi fondul RealTrust pentru daunele sub 150 € nerecuperate. Uzura normală, defecțiunile existente dinainte și reparațiile structurale rămân în sarcina proprietarului.", "Guest damage is covered on three levels: the guest deposit and platform policy, the management liability insurance, then the RealTrust fund for unrecovered damage under €150. Normal wear, pre-existing faults and structural repairs remain the owner's responsibility.") },
    { q: t("Cum declar veniturile?", "How do I declare the income?"), a: t("Primești lunar raportul cu încasările și costurile, pe care îl poți folosi la declarare sau îl poți da contabilului. Modul de impozitare depinde de situația ta (persoană fizică sau firmă), așa că îl confirmi cu un contabil; noi nu oferim consultanță fiscală.", "You receive a monthly report with revenue and costs that you can use for your tax return or give to your accountant. Taxation depends on your situation (individual or company), so confirm it with an accountant; we do not provide tax advice.") },
    { q: t("Pot folosi apartamentul și eu?", "Can I use the apartment myself?"), a: t("Da, în perioade stabilite dinainte și blocate în calendar. Regimul hotelier are sens dacă folosești apartamentul cel mult 10 nopți pe an.", "Yes, in periods agreed in advance and blocked in the calendar. Short-term rental makes sense if you use the apartment no more than 10 nights per year.") },
    { q: t("Ce se întâmplă dacă renunț?", "What happens if I cancel?"), a: t(`Contractul are ${MANAGEMENT_POLICY.contractMonths} luni în total: primele ${MANAGEMENT_POLICY.launchDays} de zile lansare inițială (nu probă), apoi ${MANAGEMENT_POLICY.postLaunchMonths} luni, cu prelungire automată pentru perioade de ${MANAGEMENT_POLICY.renewalMonths} luni. Ieșirea se face cu preaviz scris de ${MANAGEMENT_POLICY.noticeDays} de zile: în primele ${MANAGEMENT_POLICY.launchDays} de zile se datorează ${MANAGEMENT_POLICY.launchExitFeeEur} EUR + TVA, recuperarea costurilor de lansare suportate efectiv (configurare listări, fotografii, onboarding), nu o penalitate — nu se datorează la culpa RealTrust, la neîndeplinirea repetată a angajamentelor, la forță majoră de peste 60 de zile, la vânzarea dovedită a apartamentului sau la neprelungirea la termen; după lansare ieșirea nu are nicio taxă. Neprelungirea notificată cu cel puțin ${MANAGEMENT_POLICY.noticeDays} de zile înainte nu atrage nicio taxă. Rezervările confirmate în preaviz se onorează, iar încasările îți rămân. Păstrezi fotografiile și textele anunțului.`, `The contract is ${MANAGEMENT_POLICY.contractMonths} months in total: the first ${MANAGEMENT_POLICY.launchDays} days are the initial launch (not a trial), then ${MANAGEMENT_POLICY.postLaunchMonths} months, with automatic ${MANAGEMENT_POLICY.renewalMonths}-month renewal. You exit with ${MANAGEMENT_POLICY.noticeDays} days' written notice: during the first ${MANAGEMENT_POLICY.launchDays} days EUR ${MANAGEMENT_POLICY.launchExitFeeEur} + VAT is due, recovering the launch costs actually incurred (listing setup, photos, onboarding), not a penalty — it is not due in case of RealTrust's fault, repeated failure to meet its commitments, force majeure lasting over 60 days, a proven sale of the apartment or timely non-renewal; after launch there is no exit fee. Non-renewal notified at least ${MANAGEMENT_POLICY.noticeDays} days in advance carries no fee. Bookings confirmed during the notice period are honoured and the income stays yours. You keep the listing photos and texts.`) },
  ];
  return <div className="mt-10 space-y-10 border-t border-border pt-8">
    {study && <section aria-labelledby="case-title">
      <h2 id="case-title" className="font-serif text-2xl">{t("Studiu de caz real", "Real case study")}</h2>
      <p className="mt-2 text-base">{t(`Apartament ${study.rooms} camere, ${study.zone}: chirie clasică ${fmt(study.classicRentMonthly)} €, cu noi ${fmt(study.netMonthlyWithUs)} € net/lună în ${study.year}.`, `${study.rooms}-room apartment, ${study.zone}: long-term rent €${fmt(study.classicRentMonthly)}, with us €${fmt(study.netMonthlyWithUs)} net/month in ${study.year}.`)}</p>
      {(english ? study.quoteEn : study.quoteRo) && <blockquote className="mt-3 border-l-2 border-primary pl-4 text-sm italic text-muted-foreground">{english ? study.quoteEn : study.quoteRo}</blockquote>}
      {study.photoUrl && <img src={study.photoUrl} alt={t("Apartamentul din studiul de caz", "The case study apartment")} loading="lazy" className="mt-4 w-full rounded-md object-cover" />}
      <p className="mt-2 text-xs text-muted-foreground">{t("Publicat cu acordul proprietarului. Rezultatele altor apartamente pot diferi.", "Published with the owner's consent. Other apartments may differ.")}</p>
    </section>}
    {founder && <section aria-labelledby="founder-title" className="grid gap-5 md:grid-cols-[1fr_1.2fr] md:items-center">
      {founder.videoUrl ? <video controls preload="none" playsInline poster={founder.posterUrl} className="w-full rounded-md bg-muted"><source src={founder.videoUrl} />{founder.captionsUrl && <track kind="captions" src={founder.captionsUrl} srcLang="ro" default />}</video>
        : <img src={founder.photoUrl} alt={founder.name} loading="lazy" className="w-full rounded-md object-cover" />}
      <div><h2 id="founder-title" className="font-serif text-2xl">{t("Eu mă ocup de apartamentul tău", "I take care of your apartment")}</h2><p className="mt-2 font-semibold">{founder.name}</p><p className="text-sm text-muted-foreground">{english ? founder.roleEn : founder.roleRo}</p></div>
    </section>}
    <section aria-labelledby="report-title">
      <h2 id="report-title" className="font-serif text-2xl">{t("Ce primești în fiecare lună", "What you receive every month")}</h2>
      <div className="mt-4 rounded-md border border-border p-5">
        <p className="flex items-center gap-2 text-sm font-semibold"><FileText className="h-4 w-4 text-primary" aria-hidden />{t("Raport lunar pentru proprietar", "Monthly owner report")}</p>
        <ul className="mt-3 divide-y divide-border text-sm">{report.map(r => <li key={r} className="py-2.5">{r}</li>)}</ul>
        <p className="mt-3 text-xs text-muted-foreground">{t("Aceasta este structura raportului; cifrele tale apar după primele rezervări.", "This is the report structure; your figures appear after the first bookings.")}</p>
      </div>
    </section>
    <section aria-labelledby="faq-title">
      <h2 id="faq-title" className="font-serif text-2xl">{t("Întrebări frecvente", "Frequently asked questions")}</h2>
      <Accordion type="single" collapsible className="mt-3">{faq.map((f, i) => <AccordionItem key={i} value={`f${i}`}><AccordionTrigger className="min-h-12 text-left">{f.q}</AccordionTrigger><AccordionContent className="text-sm leading-relaxed text-muted-foreground">{f.a}</AccordionContent></AccordionItem>)}</Accordion>
    </section>
  </div>;
};
export default OwnerAdsTrust;
