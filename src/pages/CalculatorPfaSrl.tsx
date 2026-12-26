import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import SEOHead from "@/components/SEOHead";
import PageBreadcrumb from "@/components/PageBreadcrumb";
import { HOST_TRUST, guestRatingLabel } from "@/lib/businessFacts";
import { comparePfaSrl, PFA_SRL_DEFAULT_INPUT, type PfaSrlInput } from "@/lib/pfaSrlCalculator";

const Header = lazy(() => import("@/components/Header"));
const Footer = lazy(() => import("@/components/Footer"));
const BackToTop = lazy(() => import("@/components/BackToTop"));

const fmt = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 });
const fmtPct = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const lei = (v: number) => `${fmt.format(Math.round(v))} lei`;

interface CardProps {
  title: string;
  total: number;
  incasari: number;
  rows: Array<[string, number]>;
  ramas: number;
  best: boolean;
  warning?: string;
}

const ResultCard = ({ title, total, incasari, rows, ramas, best, warning }: CardProps) => (
  <article
    className={`relative rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-sm ${
      best ? "outline outline-2 outline-emerald-600" : ""
    }`}
  >
    {best && (
      <span className="absolute -top-3 right-4 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-medium text-white">
        Cel mai mic cost fiscal
      </span>
    )}
    <h3 className="font-serif text-lg font-semibold">{title}</h3>
    <div className="mt-2 text-3xl font-semibold">{lei(total)}</div>
    <div className="text-sm text-muted-foreground">
      cost fiscal total
      {incasari > 0 ? ` · ${fmtPct.format((100 * total) / incasari)}% din încasări` : ""}
    </div>
    <table className="mt-4 w-full text-sm">
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label} className="border-b border-border/60">
            <td className="py-1.5 pr-3 align-top text-muted-foreground">{label}</td>
            <td className="whitespace-nowrap py-1.5 text-right align-top">{lei(value)}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td className="pt-2.5 pr-3">Rămâne proprietarului*</td>
          <td className="whitespace-nowrap pt-2.5 text-right">{lei(ramas)}</td>
        </tr>
      </tbody>
    </table>
    {warning && (
      <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-[13px] leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        {warning}
      </p>
    )}
  </article>
);

const CalculatorPfaSrl = () => {
  const [input, setInput] = useState<PfaSrlInput>(PFA_SRL_DEFAULT_INPUT);
  const result = useMemo(() => comparePfaSrl(input), [input]);

  const setNumber = (key: "incasari" | "cheltuieli" | "contabilitate" | "cursEur") =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setInput((prev) => ({ ...prev, [key]: parseFloat(e.target.value) || 0 }));
  const setCheck = (key: "salariuProfit" | "dividende" | "pensionar" | "exceptieCass") =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setInput((prev) => ({ ...prev, [key]: e.target.checked }));

  const numberField = (
    id: string,
    label: string,
    key: "incasari" | "cheltuieli" | "contabilitate" | "cursEur",
    hint: string,
    step = 1000,
  ) => (
    <div>
      <label htmlFor={id} className="mt-4 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="number"
        min={0}
        step={step}
        value={input[key] || ""}
        onChange={setNumber(key)}
        className="mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base"
      />
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>
    </div>
  );

  const checkField = (
    id: string,
    key: "salariuProfit" | "dividende" | "pensionar" | "exceptieCass",
    label: string,
  ) => (
    <label htmlFor={id} className="mt-4 flex items-start gap-2.5 text-sm leading-relaxed">
      <input
        id={id}
        type="checkbox"
        checked={input[key]}
        onChange={setCheck(key)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
      />
      <span>{label}</span>
    </label>
  );

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="Calculator PFA versus SRL 2026 | Regim hotelier peste 7 camere"
        description="Comparație orientativă 2026 PFA/întreprindere individuală, SRL micro și SRL cu impozit pe profit pentru cazare în regim hotelier peste 7 camere: impozit, CAS, CASS, salariat obligatoriu și dividende."
        url="https://realtrust.ro/calculator-pfa-srl"
        breadcrumbItems={[
          { name: "Acasă", url: "https://realtrust.ro" },
          { name: "Calculator PFA versus SRL", url: "https://realtrust.ro/calculator-pfa-srl" },
        ]}
        jsonLd={[{
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Calculator PFA versus SRL 2026 — regim hotelier peste 7 camere",
          url: "https://realtrust.ro/calculator-pfa-srl",
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
          inLanguage: "ro-RO",
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
        }]}
      />
      <Suspense fallback={null}><Header /></Suspense>

      <main className="pb-16 pt-24">
        <div className="container mx-auto max-w-6xl px-4">
          <PageBreadcrumb
            items={[{ label: "Acasă", href: "/" }, { label: "Calculator PFA versus SRL" }]}
            className="hidden md:block"
          />
          <h1 className="font-serif text-2xl font-semibold text-foreground md:text-4xl">
            Peste 7 camere: PFA, întreprindere individuală sau SRL?
          </h1>
          <p className="mt-3 max-w-3xl leading-relaxed text-muted-foreground">
            Calculator orientativ pe regulile aplicabile veniturilor din 2026, din{" "}
            <Link to="/blog/forma-organizare-peste-7-camere-regim-hotelier" className="text-primary underline">
              articolul complet de pe blog
            </Link>
            . Comparați pe aceleași cifre cele trei variante: PFA/II, SRL microîntreprindere și
            SRL cu impozit pe profit.
          </p>

          <div className="mt-8 grid gap-6 lg:grid-cols-[340px_1fr]">
            <section aria-label="Date de intrare" className="h-fit rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="font-serif text-xl font-semibold">Datele dumneavoastră</h2>
              {numberField(
                "incasari",
                "Încasări anuale după comisionul platformelor (lei)",
                "incasari",
                "Venitul brut din art. 68^3: sumele încasate, fără comisionul Booking.com/Airbnb.",
              )}
              {numberField(
                "cheltuieli",
                "Cheltuieli reale anuale de operare (lei)",
                "cheltuieli",
                "Curățenie, utilități, consumabile, administrare, reparații — fără salariul de mai jos și fără taxe. La PFA/II nu se deduc peste cota forfetară de 30%.",
              )}
              {numberField(
                "contabilitate",
                "Cost anual contabilitate SRL (lei, orientativ)",
                "contabilitate",
                "Editabil: oferta contabilului dumneavoastră. Nu se aplică la PFA/II.",
                500,
              )}
              {numberField(
                "curs",
                "Curs EUR/lei pentru plafonul micro de 100.000 €",
                "cursEur",
                "",
                0.01,
              )}
              {checkField(
                "salariuProfit",
                "salariuProfit",
                "Proprietarul este salariat și la SRL cu impozit pe profit (salariu minim brut 4.050 lei/lună). La micro salariatul este obligatoriu.",
              )}
              {checkField(
                "dividende",
                "dividende",
                "Profitul SRL se distribuie integral ca dividende (impozit 16% + CASS pe plafoane).",
              )}
              {checkField("pensionar", "pensionar", "Sunt pensionar (exceptat de CAS la PFA/II).")}
              {checkField(
                "exceptieCass",
                "exceptieCass",
                "Am salarii de cel puțin 6 salarii minime pe an sau venituri din pensie (nu datorez diferența până la baza minimă CASS la PFA/II).",
              )}
            </section>

            <section aria-label="Rezultate" className="grid h-fit gap-4 md:grid-cols-3">
              <ResultCard
                title="PFA / întreprindere individuală"
                total={result.pfa.total}
                incasari={input.incasari}
                ramas={result.pfa.ramas}
                best={result.best === "pfa"}
                warning={
                  result.pfa.cheltuieliPesteForfetar
                    ? "Cheltuielile reale depășesc cota forfetară de 30%: la PFA/II diferența nu se deduce."
                    : undefined
                }
                rows={[
                  ["Impozit 10% pe venitul net forfetar (70% din încasări)", result.pfa.impozit],
                  ["CASS 10% pe venitul net (bază 6–72 salarii minime)", result.pfa.cass],
                  ["CAS 25% (de la 12 salarii minime venit net)", result.pfa.cas],
                ]}
              />
              <ResultCard
                title="SRL microîntreprindere"
                total={result.micro.total}
                incasari={input.incasari}
                ramas={result.micro.ramas}
                best={result.best === "micro"}
                warning={
                  !result.micro.eligibil
                    ? "Încasările depășesc plafonul micro de 100.000 € la cursul introdus: firma trece la impozit pe profit din trimestrul depășirii."
                    : undefined
                }
                rows={[
                  ["Impozit micro 1% din venituri", result.micro.impozit],
                  ["Cost fiscal salariat obligatoriu (salariu minim)", result.micro.costFiscalSalariat],
                  ["Impozit pe dividende 16%", result.micro.impozitDividende],
                  ["CASS pe dividende (plafoane)", result.micro.cassDividende],
                ]}
              />
              <ResultCard
                title="SRL cu impozit pe profit"
                total={result.profit.total}
                incasari={input.incasari}
                ramas={result.profit.ramas}
                best={result.best === "profit"}
                warning={
                  result.profit.profitBrut < 0
                    ? "Profitul impozabil este negativ la aceste cifre: impozitul pe profit este 0, dar pierderea și condițiile de distribuire a dividendelor se verifică cu contabilul."
                    : undefined
                }
                rows={[
                  ["Impozit pe profit 16%", result.profit.impozit],
                  ["Cost fiscal salariu proprietar", result.profit.costFiscalSalariat],
                  ["Impozit pe dividende 16%", result.profit.impozitDividende],
                  ["CASS pe dividende (plafoane)", result.profit.cassDividende],
                ]}
              />
            </section>
          </div>

          <div className="mt-8 max-w-4xl space-y-4 leading-relaxed text-muted-foreground">
            <p>
              <strong className="text-foreground">Cum se calculează (2026).</strong> Salariul minim
              de referință: 4.050 lei. <strong className="text-foreground">PFA/II:</strong> venit
              net = 70% din încasări (cotă forfetară de cheltuieli 30%); impozit 10% din venitul
              net; CASS 10% pe venitul net, cu baza între 6 și 72 de salarii minime
              (24.300–291.600 lei); CAS 25% de la 12 salarii minime venit net, la baza minimă de
              12, respectiv 24 de salarii minime.{" "}
              <strong className="text-foreground">SRL micro:</strong> 1% din venituri, plafon
              100.000 € cumulat cu întreprinderile legate, salariat obligatoriu.{" "}
              <strong className="text-foreground">SRL profit:</strong> 16% din profitul impozabil,
              cu cheltuielile reale deductibile. Salariul minim brut de 4.050 lei/lună înseamnă un
              cost fiscal anual de aproximativ 21.263 lei (CAS, CASS, impozit pe salariu și
              contribuția asiguratorie pentru muncă); salariul net ajunge la proprietar și este
              inclus în „rămâne proprietarului". Dividendele distribuite din 2026: impozit 16%,
              plus CASS pe plafoane (2.430 / 4.860 / 9.720 lei de la 6 / 12 / 24 de salarii minime
              venituri cumulate din categoriile prevăzute de lege — aici calculată doar pe
              dividende).
            </p>
            <p>
              Nu sunt incluse: TVA (plafon de scutire 395.000 lei; 11% la cazare pentru plătitori;
              21% pe comisionul platformelor prin cod special pentru neplătitori), taxa de ședere
              (taxa de promovare turistică) — în Timișoara 2%, în modelul RealTrust exclusiv în
              sarcina proprietarului — chiria plătită de firmă proprietarului pentru apartamentele
              personale, alte venituri care se cumulează pentru CASS și costurile de înființare.
              Răspunderea diferă: la PFA/II cu întreg patrimoniul personal, la SRL până la
              capitalul subscris.
            </p>
            <p>
              Calculatorul are caracter orientativ și nu înlocuiește consultanța fiscală sau
              juridică. Faceți calculul final cu contabilul, pe un an complet estimat.
            </p>
            <p className="text-sm">
              * „Rămâne proprietarului" = încasări − cheltuieli reale (− contabilitate la SRL) −
              cost fiscal total; la SRL include salariul net al proprietarului și dividendele
              nete, dacă distribuirea este bifată.
            </p>
            <p className="border-t border-border pt-4 text-sm">
              RealTrust &amp; ApArt Hotel administrează {HOST_TRUST.managedProperties} cazări active
              în Timișoara · {guestRatingLabel("ro")}/10 din {HOST_TRUST.bookingReviews} de recenzii
              pe Booking.com.{" "}
              <Link to="/blog/forma-organizare-peste-7-camere-regim-hotelier" className="text-primary underline">
                Articolul complet
              </Link>{" "}
              ·{" "}
              <Link to="/calculator-randament" className="text-primary underline">
                Calculatorul de randament
              </Link>{" "}
              ·{" "}
              <Link to="/proprietari-timisoara" className="text-primary underline">
                Pagina pentru proprietari
              </Link>
            </p>
          </div>
        </div>
      </main>

      <Suspense fallback={null}><Footer /></Suspense>
      <Suspense fallback={null}><BackToTop /></Suspense>
    </div>
  );
};

export default CalculatorPfaSrl;
