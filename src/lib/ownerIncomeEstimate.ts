/**
 * Estimare venit proprietari Timișoara: chirie clasică vs. regim hotelier RealTrust.
 * Coeficienți pe tip, zonă/complex, suprafață, parcare și finisaje.
 * Net = definiția unică: canale, utilități, administrare și impozit ilustrativ 7%; înainte de TVA pe comision, ocupare 70%.
 */
import { calculateClassicNetIncome, calculateHotelNetIncome, MANAGEMENT_POLICY } from "./managementPolicy";
export const PROPERTY_TYPES = [
  { value: "garsoniera", label: "Garsonieră", refSqm: 32, classicRent: 340, adr: 52 },
  { value: "2-camere", label: "2 camere", refSqm: 55, classicRent: 460, adr: 66 },
  { value: "3-camere", label: "3 camere", refSqm: 75, classicRent: 600, adr: 85 },
  { value: "penthouse", label: "Penthouse", refSqm: 110, classicRent: 1000, adr: 130 },
  // Orientative whole-property benchmarks, not verified local market medians.
  { value: "casa-vila", label: "Casă / Vilă", refSqm: 150, classicRent: 1100, adr: 150 },
  { value: "vila-vacanta", label: "Vilă de vacanță", refSqm: 200, classicRent: 1400, adr: 180 },
  { value: "pensiune-boutique", label: "Pensiune / Boutique", refSqm: 500, classicRent: 3000, adr: 500 },
  { value: "hotel-motel", label: "Hotel / Motel", refSqm: 1500, classicRent: 8000, adr: 1400 },
] as const;

// rent = chiria mediană reală pe zonă / mediana Timișoara (~460 €, 2 camere),
// din anunțurile de închiriere colectate de RealTrust în ultimele 12 luni (oct. 2026).
// adr = cererea pe termen scurt. Central recalibrat 18 dec. 2026: 1,20 → 1,05, nivelul
// Fructus Plaza / City of Mara. Sursa: portofoliul RealTrust (19 cazări active, mediana
// tarifului de bază cerut 80 €/noapte, unități preponderent premium în ansambluri noi) și
// indicele central VDI.ro oct. 2026 (Cetății + Iosefin: vânzare 1.807 €/mp, chirie 430 €);
// fondul vechi central (Iosefin/Elisabetin/Fabric, chirie 0,93) nu susține cel mai mare ADR
// din grilă, iar la 1,20 cazurile centrale ieșeau la 11–15% înainte de plafonul de 9,4%.
// La 1,05: 2 camere 79 → 69 €/noapte, randament ~9,1% la benchmarkul de vânzare al grilei.
// Ocuparea nu variază pe zonă:
// toate estimările folosesc ocuparea implicită 70% din MANAGEMENT_POLICY (interval aprobat 65–75%).
export const ZONES = [
  { value: "city-of-mara", label: "City of Mara", rent: 1.3, adr: 1.05 },
  { value: "nordone", label: "NordOne", rent: 1.41, adr: 1.1 },
  { value: "ring-residence", label: "Ring Residence", rent: 1.0, adr: 1.0 },
  { value: "fructus", label: "Fructus Plaza", rent: 1.04, adr: 1.05 },
  { value: "torontalului", label: "Calea Torontalului", rent: 1.09, adr: 0.95 },
  { value: "complex-studentesc", label: "Complex Studențesc", rent: 0.76, adr: 0.9 },
  { value: "central", label: "Central / Iosefin / Elisabetin", rent: 0.93, adr: 1.05 },
  { value: "alta-zona", label: "Altă zonă", rent: 0.98, adr: 0.95 },
] as const;

export type PropertyTypeValue = (typeof PROPERTY_TYPES)[number]["value"];
export type ZoneValue = (typeof ZONES)[number]["value"];
export type Finish = "standard" | "premium";

const DAYS_PER_MONTH = 30.4;

export interface EstimateInput {
  type: PropertyTypeValue;
  zone: ZoneValue;
  surface: number;
  parking: boolean;
  finish: Finish;
  channelFeeRate?: number;
  utilities?: number;
  commissionRate?: number;
  /** Explicit neutral regional or approved local profile; existing callers keep their zone. */
  zoneProfile?: { rent: number; adr: number };
  /** Tariff multiplier for parking; default 1.05. The unified calculator applies its own approved value. */
  parkingAdrFactor?: number;
}

export interface EstimateResult {
  classicRent: number;
  /** Chiria clasică netă, după costuri/goluri 5% și impozit ilustrativ 8%. */
  classicNet: number;
  nightlyRate: number;
  occupancy: number;
  grossHotel: number;
  netRealTrust: number;
  netMin: number;
  netMax: number;
  monthlyDelta: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function estimateOwnerIncome(i: EstimateInput): EstimateResult {
  const t = PROPERTY_TYPES.find((x) => x.value === i.type) ?? PROPERTY_TYPES[1];
  const z = i.zoneProfile ?? ZONES.find((x) => x.value === i.zone) ?? ZONES[ZONES.length - 1];
  const size = clamp((i.surface || t.refSqm) / t.refSqm, 0.8, 1.4);
  const premium = i.finish === "premium";

  const classic = t.classicRent * z.rent * size * (premium ? 1.15 : 1) + (i.parking ? 40 : 0);
  const nightly = t.adr * z.adr * Math.sqrt(size) * (premium ? 1.2 : 1) * (i.parking ? (i.parkingAdrFactor ?? 1.05) : 1);
  const gross = nightly * DAYS_PER_MONTH * MANAGEMENT_POLICY.occupancyDefault;
  // Existing operating assumptions are exposed to the visitor; not commercial prices.
  const net = calculateHotelNetIncome({ gross, channelFees: gross * (i.channelFeeRate ?? .15), utilities: i.utilities ?? 120, commissionRate: i.commissionRate }).netIncome;
  const classicNet = calculateClassicNetIncome(classic).netIncome;

  return {
    classicRent: Math.round(classic),
    classicNet: Math.round(classicNet),
    nightlyRate: Math.round(nightly),
    occupancy: MANAGEMENT_POLICY.occupancyDefault,
    grossHotel: Math.round(gross),
    netRealTrust: Math.round(net),
    netMin: Math.round(net * 0.9),
    netMax: Math.round(net * 1.1),
    monthlyDelta: Math.round(net - classicNet),
  };
}
