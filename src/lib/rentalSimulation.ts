import { calculateHotelNetIncome } from "./managementPolicy";

export interface ProfitSimulationInput {
  adr: number;
  occupancy: number;
  cleaningCost: number;
  managementFee: number;
  platformFee: number;
  avgStayDuration: number;
  daysPerMonth?: number;
  monthlyFixedCosts?: number;
  paymentProcessingFee?: number;
}

/** Accommodation revenue excludes the separate guest-paid cleaning/linen charge. */
export function calculateProfitSimulation(input: ProfitSimulationInput) {
  const occupiedDays = Math.round(input.occupancy / 100 * (input.daysPerMonth ?? 30));
  const numberOfStays = Math.round(occupiedDays / Math.max(1, input.avgStayDuration));
  const grossRevenue = input.adr * occupiedDays;
  const paymentCost = grossRevenue * (input.paymentProcessingFee ?? 0) / 100;
  const managed = calculateHotelNetIncome({
    gross: grossRevenue,
    channelFees: grossRevenue * input.platformFee / 100,
    utilities: input.monthlyFixedCosts ?? 0,
    commissionRate: input.managementFee / 100,
    otherCosts: paymentCost,
  });
  return {
    occupiedDays, numberOfStays, grossRevenue,
    commissionBase: managed.commissionBase,
    managementCost: managed.managementFee,
    platformCost: managed.channelFees,
    utilities: managed.utilities, paymentCost,
    cleaningCosts: 0,
    guestCleaningCharges: input.cleaningCost * numberOfStays,
    totalCosts: grossRevenue - managed.netIncome,
    netProfit: managed.netIncome,
    yearlyGross: grossRevenue * 12,
    yearlyNet: managed.netIncome * 12,
  };
}

export interface AdvancedSimulationInput {
  classicRent: number;
  daysPerMonth: number;
  nightlyRate: number;
  occupancyWithoutSystem: number;
  rateUpliftWithSystem: number;
  occupancyUpliftWithSystem: number;
  platformCommission: number;
  paymentProcessingFee: number;
  cleaningCostPerStay: number;
  averageStayDuration: number;
  monthlyFixedCosts: number;
  managementFee: number;
}

export function calculateAdvancedSimulation(input: AdvancedSimulationInput) {
  const managed = calculateProfitSimulation({
    adr: input.nightlyRate * (1 + input.rateUpliftWithSystem / 100),
    occupancy: Math.min(input.occupancyWithoutSystem + input.occupancyUpliftWithSystem, 95),
    daysPerMonth: input.daysPerMonth,
    platformFee: input.platformCommission,
    paymentProcessingFee: input.paymentProcessingFee,
    monthlyFixedCosts: input.monthlyFixedCosts,
    managementFee: input.managementFee,
    cleaningCost: input.cleaningCostPerStay,
    avgStayDuration: input.averageStayDuration,
  });
  const grossWithout = Math.round(input.occupancyWithoutSystem / 100 * input.daysPerMonth) * input.nightlyRate;
  const netWithoutSystem = Math.round(grossWithout * (1 - input.platformCommission / 100 - input.paymentProcessingFee / 100) - input.monthlyFixedCosts);
  const netWithSystem = Math.round(managed.netProfit);
  // classicRent e introdus deja net de utilizator (eticheta din calculatorul avansat).
  const diffVsClassic = netWithSystem - input.classicRent;
  return {
    classicRent: input.classicRent, netWithoutSystem, netWithSystem,
    diffVsClassic, yearlyDiff: diffVsClassic * 12,
    percentVsClassic: input.classicRent > 0 ? Math.round(diffVsClassic / input.classicRent * 1000) / 10 : 0,
    managed,
  };
}