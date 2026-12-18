import { YIELD_RANGE } from "@/lib/calculatorValuation";
import { SENSITIVITY_LABEL, sensitivityPct, sensitivityYieldText, type SensitivityScenarios } from "@/lib/calculatorSensitivity";

const fmt = (n: number) => n.toLocaleString("ro-RO");

export function CalculatorSensitivity({ data, language }: { data: SensitivityScenarios; language: "ro" | "en" }) {
  const ro = language === "ro";
  const yieldCell = (v: number | null) => sensitivityYieldText(v, language) ?? "—";
  const head = (first: string) => (
    <thead>
      <tr className="text-left text-xs text-muted-foreground">
        <th scope="col" className="py-1.5 pl-2 pr-2 font-medium">{first}</th>
        <th scope="col" className="py-1.5 pr-2 text-right font-medium">{ro ? "Venit net / lună" : "Net income / month"}</th>
        <th scope="col" className="py-1.5 pr-2 text-right font-medium">{ro ? "Randament net / an" : "Net yield / year"}</th>
      </tr>
    </thead>
  );
  return (
    <section className="rounded-2xl border border-border bg-background p-3 md:p-4" aria-label={SENSITIVITY_LABEL[language]}>
      <p className="text-sm font-semibold text-foreground">{SENSITIVITY_LABEL[language]}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {ro ? "Același calcul ca estimarea de mai sus; se schimbă doar gradul de ocupare." : "Same calculation as the estimate above; only the occupancy changes."}
      </p>
      <table className="mt-2 w-full text-sm">
        {head(ro ? "Ocupare" : "Occupancy")}
        <tbody>
          {data.occupancy.map((r) => (
            <tr key={r.occupancy} className={r.current ? "bg-primary/10 font-semibold text-foreground" : "text-foreground"} aria-current={r.current ? "true" : undefined}>
              <th scope="row" className={`rounded-l-md py-2 pl-2 pr-2 text-left ${r.current ? "font-semibold" : "font-normal"}`}>
                {Math.round(r.occupancy * 100)}%
                {r.current && <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">{ro ? "scenariul tău" : "your scenario"}</span>}
              </th>
              <td className="py-2 pr-2 text-right">~{fmt(r.netMonthly)} €</td>
              <td className="rounded-r-md py-2 pr-2 text-right">{yieldCell(r.yieldPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <details className="mt-2 border-t border-border pt-1">
        <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-primary">
          {ro ? "Vezi și pe pachete de administrare" : "See by management package"}
        </summary>
        <p className="text-xs text-muted-foreground">
          {ro ? "La ocuparea scenariului tău; se schimbă doar comisionul de administrare." : "At your scenario's occupancy; only the management fee changes."}
        </p>
        <table className="mt-2 w-full text-sm">
          {head(ro ? "Pachet" : "Package")}
          <tbody>
            {data.packages.map((p) => (
              <tr key={p.key} className="text-foreground">
                <th scope="row" className="py-2 pl-2 pr-2 text-left font-normal">{ro ? p.ro : p.en} {Math.round(p.rate * 100)}% + {ro ? "TVA" : "VAT"}</th>
                <td className="py-2 pr-2 text-right">~{fmt(p.netMonthly)} €</td>
                <td className="py-2 pr-2 text-right">{yieldCell(p.yieldPct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <p className="mt-2 text-xs text-muted-foreground">
        {ro
          ? "Interval realist anual de ocupare: 65–75%. Valorile de 55% și 85% arată cât de sensibil este rezultatul, nu o prognoză. Venitul net include impozitul ilustrativ 7%; cifrele nu includ TVA pe comision, taxa de ședere și reparațiile."
          : "Realistic annual occupancy range: 65–75%. The 55% and 85% values show how sensitive the result is, not a forecast. Net income includes illustrative 7% tax; figures exclude VAT on the fee, the stay tax and repairs."}
        {data.aboveHistoricRange && (ro
          ? ` Randamentul se afișează plafonat la ${sensitivityPct(YIELD_RANGE.max, "ro")}%: media istorică a portofoliului este ${sensitivityPct(YIELD_RANGE.min, "ro")}% – ${sensitivityPct(YIELD_RANGE.max, "ro")}% net/an.`
          : ` Yield is shown capped at ${YIELD_RANGE.max}%: the historical portfolio average is ${YIELD_RANGE.min}% – ${YIELD_RANGE.max}% net/yr.`)}
      </p>
    </section>
  );
}
