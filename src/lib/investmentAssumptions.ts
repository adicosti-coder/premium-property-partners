/**
 * Ipoteze comune ale calculatoarelor de investiție (achiziție, motor, proprietate).
 * Orice cifră afișată care depinde de ele trebuie să le declare lângă rezultat,
 * ca „net” să însemne același lucru pe toate suprafețele.
 */
export const INVESTMENT_ASSUMPTIONS = {
  /** Costuri de achiziție adăugate la preț (notar, taxe, comision), ca fracție din preț. */
  acquisitionCostRate: 0.02,
  /** Apreciere anuală presupusă a proprietății în proiecțiile pe termen lung. */
  appreciationRate: 0.04,
  /** Durata creditului ipotecar presupusă, în luni (25 de ani). */
  loanTermMonths: 300,
  /** Canale de rezervare, ca fracție din încasările brute de cazare. */
  channelFeeRate: 0.15,
  /** Utilități estimate la proprietar, €/lună; nu reduc baza comisionului. */
  utilitiesMonthly: 120,
  /** Impozit ilustrativ pe venitul din regim hotelier. */
  hotelTaxRate: 0.07,
  /** Impozit ilustrativ pe chiria clasică. */
  classicTaxRate: 0.08,
  /** Costuri/goluri presupuse la chiria clasică, ca fracție din chirie. */
  classicCostRate: 0.05,
} as const;

export const clampPct = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback;

export const clampNonNegative = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? Math.max(0, value) : fallback;

/** Rata lunară a unui credit cu dobândă fixă; 0 fără credit. */
export function monthlyLoanPayment(principal: number, annualInterestPct: number, termMonths = INVESTMENT_ASSUMPTIONS.loanTermMonths): number {
  if (!(principal > 0) || !(termMonths > 0)) return 0;
  const r = clampNonNegative(annualInterestPct) / 100 / 12;
  if (r === 0) return principal / termMonths;
  const factor = Math.pow(1 + r, termMonths);
  return (principal * r * factor) / (factor - 1);
}

/** Soldul rămas al creditului după `monthsPaid` rate lunare. */
export function remainingLoanBalance(principal: number, annualInterestPct: number, monthsPaid: number, termMonths = INVESTMENT_ASSUMPTIONS.loanTermMonths): number {
  if (!(principal > 0)) return 0;
  const paid = Math.min(Math.max(0, monthsPaid), termMonths);
  const r = clampNonNegative(annualInterestPct) / 100 / 12;
  if (r === 0) return Math.max(0, principal * (1 - paid / termMonths));
  const payment = monthlyLoanPayment(principal, annualInterestPct, termMonths);
  const growth = Math.pow(1 + r, paid);
  return Math.max(0, principal * growth - (payment * (growth - 1)) / r);
}

/**
 * Avere netă după `years`: capitalul propriu în proprietate (valoare apreciată
 * minus soldul creditului) plus cashflow-ul cumulat. Vechea formulă aduna
 * valoarea întreagă a proprietății peste cashflow, ignorând datoria rămasă.
 */
export function netWealthAfterYears(input: {
  price: number;
  loanPrincipal: number;
  annualInterestPct: number;
  annualCashflow: number;
  years: number;
  appreciationRate?: number;
}): number {
  const years = Math.max(0, input.years);
  const value = input.price * Math.pow(1 + (input.appreciationRate ?? INVESTMENT_ASSUMPTIONS.appreciationRate), years);
  const balance = remainingLoanBalance(input.loanPrincipal, input.annualInterestPct, years * 12);
  return value - balance + input.annualCashflow * years;
}

/** Profit la ieșire: avere netă minus capitalul propriu investit inițial. */
export function exitProfit(input: Parameters<typeof netWealthAfterYears>[0] & { initialCashInvested: number }): number {
  return netWealthAfterYears(input) - Math.max(0, input.initialCashInvested);
}

export const investmentAssumptionsText = {
  ro: "Ipoteze comune: costuri de achiziție 2% din preț, apreciere presupusă 4%/an în proiecții, credit pe 25 de ani la dobânda introdusă, canale 15%, utilități proprietar 120 €/lună, administrare Standard 20% + TVA din încasările nete (ce virează efectiv Booking/Airbnb), impozit ilustrativ 7% hotelier / 8% chirie clasică (chiria clasică netă scade și 5% costuri/goluri) — definiția unică a lui „net”. Cifrele nu includ TVA pe comision, taxa de ședere (la proprietar), reparațiile și costurile de vânzare. Estimări, fără garanție de venit.",
  en: "Shared assumptions: acquisition costs 2% of price, assumed appreciation 4%/year in projections, 25-year loan at the entered rate, channel fees 15%, owner utilities €120/month, Standard management 20% + VAT of net receipts (actual Booking/Airbnb payout), illustrative tax 7% hotel regime / 8% classic rent (net classic rent also deducts 5% costs/vacancy) — the single definition of \u201cnet\u201d. Figures exclude VAT on the fee, the stay tax (owner's), repairs and selling costs. Estimates, no income guarantee.",
} as const;
