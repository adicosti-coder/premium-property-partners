import { Coins, Percent, TrendingUp, MessageCircle } from "lucide-react";
import { getPropertyInvestmentMetrics } from "@/lib/propertyInvestmentMetrics";

/**
 * „Oferta reală" de pe pagina apartamentului: prețul din anunț, comisionul
 * RealTrust de administrare (15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb)) și profitul net estimat
 * (circa 6,5–9,4% pe an din valoarea apartamentului, ca estimare).
 */
type Props = {
  name: string;
  price?: number | null;
  language?: string;
};

const WA_NUMBER = "40799069256";

const PropertyOfferBox = ({ name, price, language = "ro" }: Props) => {
  const ro = language !== "en";
  const value = Number(price) || 0;
  const metrics = getPropertyInvestmentMetrics(value);
  if (!metrics) return null;

  const eur = (v: number) =>
    `${Math.round(v).toLocaleString(ro ? "ro-RO" : "en-US")} €`;

  const { annualNetMin: netYearMin, annualNetMax: netYearMax, monthlyNetMin: netMonthMin, monthlyNetMax: netMonthMax } = metrics;

  const rows = [
    {
      icon: Coins,
      label: ro ? "Preț din anunț" : "Listing price",
      value: eur(value),
      hint: ro ? "Prețul cerut, fără costuri de achiziție" : "Asking price, purchase costs excluded",
    },
    {
      icon: Percent,
      label: ro ? "Property Management RealTrust" : "RealTrust Property Management",
      value: ro ? "15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb)" : "15–25% + VAT of net receipts (actual Booking/Airbnb payout)",
      hint: ro
        ? "Utilitățile sunt costuri ale proprietarului și nu reduc baza comisionului; menaj separat. Suma comisionului se calculează din încasările reale, nu din prețul apartamentului. Estimările nu includ TVA pe comision."
        : "Owner utilities do not reduce the commission base; cleaning is separate. The fee amount is calculated from actual receipts, not the property price. Estimates exclude VAT on the fee.",
    },
    {
      icon: TrendingUp,
      label: ro ? "Profit net estimat" : "Estimated net profit",
      value: `${eur(netMonthMin)}–${eur(netMonthMax)}/${ro ? "lună" : "mo"} · ${eur(netYearMin)}–${eur(netYearMax)}/${ro ? "an" : "yr"}`,
      hint: ro
        ? "Între 6,5% și 9,4% pe an — în funcție de zonă, ocupare și costurile reale"
        : "Between 6.5% and 9.4% per year — depending on area, occupancy and real costs",
    },
  ];

  const waText = ro
    ? `Bună ziua! Aș vrea oferta pentru ${name} (preț anunț ${eur(value)}).`
    : `Hello! I'd like the offer for ${name} (listed at ${eur(value)}).`;

  return (
    <section
      aria-label={ro ? "Oferta pentru acest apartament" : "Offer for this apartment"}
      className="rounded-2xl border bg-card p-5 sm:p-6 space-y-4"
    >
      <h2 className="text-lg font-semibold">
        {ro ? "Oferta pentru acest apartament" : "Offer for this apartment"}
      </h2>

      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start gap-3">
            <r.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                {r.label}: <span className="font-semibold">{r.value}</span>
              </p>
              <p className="text-xs text-muted-foreground">{r.hint}</p>
            </div>
          </li>
        ))}
      </ul>

      <a
        href={`https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(waText)}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={ro ? "Cere oferta pe WhatsApp pentru acest apartament" : "Request the offer on WhatsApp"}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <MessageCircle className="h-4 w-4" />
        {ro ? "Cere oferta pe WhatsApp" : "Request the offer on WhatsApp"}
      </a>

      <p className="text-xs text-muted-foreground">
        {ro
          ? "Cifrele sunt estimative și se confirmă după vizionare și evaluare, fără nicio obligație."
          : "Figures are estimates, confirmed after the viewing and valuation, with no obligation."}
      </p>
    </section>
  );
};

export default PropertyOfferBox;
