/**
 * Calculator orientativ PFA / întreprindere individuală versus SRL,
 * pe regulile aplicabile veniturilor din 2026 pentru cazare în regim
 * hotelier peste 7 camere. Aceleași reguli și același exemplu ca în
 * articolul „Peste 7 camere în regim hotelier" de pe blog:
 * 300.000 lei încasări după comision -> PFA/II 66.300 lei cost fiscal.
 *
 * Nu include TVA, taxa de ședere (taxa de promovare turistică), chiria
 * firmei către proprietar, alte venituri cumulate pentru CASS sau
 * costurile de înființare. Nu înlocuiește consultanța fiscală/juridică.
 */

/** Salariul minim brut de referință 2026 (lei/lună). */
export const SALARIU_MINIM_2026 = 4050;
/** Plafonul microîntreprinderii, în euro, cumulat cu întreprinderile legate. */
export const PLAFON_MICRO_EUR = 100000;

export interface PfaSrlInput {
  /** Încasări anuale după comisionul platformelor (lei). */
  incasari: number;
  /** Cheltuieli reale anuale de operare (lei), fără salariu și fără taxe. */
  cheltuieli: number;
  /** Cost anual orientativ de contabilitate SRL (lei). */
  contabilitate: number;
  /** Curs EUR/lei pentru plafonul micro. */
  cursEur: number;
  /** Proprietarul este salariat și la SRL cu impozit pe profit. */
  salariuProfit: boolean;
  /** Profitul SRL se distribuie integral ca dividende. */
  dividende: boolean;
  /** Pensionar: exceptat de CAS la PFA/II. */
  pensionar: boolean;
  /** Salarii de cel puțin 6 salarii minime/an sau pensie: fără diferența până la baza minimă CASS. */
  exceptieCass: boolean;
}

export const PFA_SRL_DEFAULT_INPUT: PfaSrlInput = {
  incasari: 300000,
  cheltuieli: 90000,
  contabilitate: 6000,
  cursEur: 5,
  salariuProfit: true,
  dividende: true,
  pensionar: false,
  exceptieCass: false,
};

export interface PfaResult {
  impozit: number;
  cass: number;
  cas: number;
  total: number;
  ramas: number;
  /** Cheltuielile reale depășesc cota forfetară de 30%. */
  cheltuieliPesteForfetar: boolean;
}

export interface SrlResult {
  impozit: number;
  costFiscalSalariat: number;
  impozitDividende: number;
  cassDividende: number;
  total: number;
  ramas: number;
  salariat: boolean;
  profitBrut: number;
}

export interface PfaSrlComparison {
  pfa: PfaResult;
  micro: SrlResult & { eligibil: boolean };
  profit: SrlResult;
  /** Varianta cu cel mai mic cost fiscal; micro doar dacă e eligibilă. */
  best: "pfa" | "micro" | "profit" | null;
}

// Salariu minim brut: cost total angajator și partea fiscală
// (CAS 25%, CASS 10%, impozit pe salariu 10%, CAM 2,25%).
const brutAnual = SALARIU_MINIM_2026 * 12; // 48.600
const casSalariat = 0.25 * brutAnual;
const cassSalariat = 0.1 * brutAnual;
const impozitSalariat = 0.1 * (brutAnual - casSalariat - cassSalariat);
const cam = 0.0225 * brutAnual;
const COST_TOTAL_SALARIAT = brutAnual + cam;
/** Costul fiscal anual al salariatului la salariu minim: aproximativ 21.263 lei. */
export const COST_FISCAL_SALARIAT = casSalariat + cassSalariat + impozitSalariat + cam;

function cassDividende(dividendeBrute: number): number {
  if (dividendeBrute >= 24 * SALARIU_MINIM_2026) return 9720;
  if (dividendeBrute >= 12 * SALARIU_MINIM_2026) return 4860;
  if (dividendeBrute >= 6 * SALARIU_MINIM_2026) return 2430;
  return 0;
}

const pozitiv = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

export function comparePfaSrl(raw: PfaSrlInput): PfaSrlComparison {
  const incasari = pozitiv(raw.incasari);
  const cheltuieli = pozitiv(raw.cheltuieli);
  const contabilitate = pozitiv(raw.contabilitate);
  const cursEur = pozitiv(raw.cursEur) || 5;

  // --- PFA / întreprindere individuală ---
  const venitNetPfa = 0.7 * incasari; // cotă forfetară de cheltuieli 30%
  const impozitPfa = 0.1 * venitNetPfa;
  const bazaCass = Math.min(
    Math.max(venitNetPfa, raw.exceptieCass ? 0 : 6 * SALARIU_MINIM_2026),
    72 * SALARIU_MINIM_2026,
  );
  const cassPfa = venitNetPfa > 0 ? 0.1 * bazaCass : 0;
  let casPfa = 0;
  if (!raw.pensionar) {
    if (venitNetPfa >= 24 * SALARIU_MINIM_2026) casPfa = 0.25 * 24 * SALARIU_MINIM_2026;
    else if (venitNetPfa >= 12 * SALARIU_MINIM_2026) casPfa = 0.25 * 12 * SALARIU_MINIM_2026;
  }
  const totalPfa = impozitPfa + cassPfa + casPfa;
  const pfa: PfaResult = {
    impozit: impozitPfa,
    cass: cassPfa,
    cas: casPfa,
    total: totalPfa,
    ramas: incasari - cheltuieli - totalPfa,
    cheltuieliPesteForfetar: incasari > 0 && cheltuieli > 0.3 * incasari,
  };

  // --- SRL (micro sau impozit pe profit) ---
  const srl = (micro: boolean): SrlResult => {
    const salariat = micro || raw.salariuProfit; // la micro salariatul e obligatoriu
    const costSalariat = salariat ? COST_TOTAL_SALARIAT : 0;
    const costFiscalSalariat = salariat ? COST_FISCAL_SALARIAT : 0;
    const profitBrut = incasari - cheltuieli - contabilitate - costSalariat;
    const impozit = micro ? 0.01 * incasari : 0.16 * Math.max(profitBrut, 0);
    const distributabil = Math.max(profitBrut - impozit, 0);
    const impozitDividende = raw.dividende ? 0.16 * distributabil : 0;
    const cassDiv = raw.dividende ? cassDividende(distributabil) : 0;
    const total = impozit + costFiscalSalariat + impozitDividende + cassDiv;
    return {
      impozit,
      costFiscalSalariat,
      impozitDividende,
      cassDividende: cassDiv,
      total,
      ramas: incasari - cheltuieli - contabilitate - total,
      salariat,
      profitBrut,
    };
  };

  const microEligibil = incasari <= PLAFON_MICRO_EUR * cursEur;
  const micro = { ...srl(true), eligibil: microEligibil };
  const profit = srl(false);

  let best: PfaSrlComparison["best"] = null;
  if (incasari > 0) {
    const variante: Array<{ id: NonNullable<PfaSrlComparison["best"]>; total: number; eligibil: boolean }> = [
      { id: "pfa", total: pfa.total, eligibil: true },
      { id: "micro", total: micro.total, eligibil: microEligibil },
      { id: "profit", total: profit.total, eligibil: true },
    ];
    best = variante
      .filter((v) => v.eligibil)
      .reduce((a, b) => (b.total < a.total ? b : a)).id;
  }

  return { pfa, micro, profit, best };
}
