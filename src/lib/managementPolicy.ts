/** Official commercial rules; operating-cost inputs remain explicit estimates. */
export const MANAGEMENT_POLICY = {
  commissionMin: 0.15,
  commissionMax: 0.25,
  commissionDefault: 0.20,
  occupancyDefault: 0.70,
  occupancyMin: 0.65,
  occupancyMax: 0.75,
  /** Initial launch period included in the total contract duration. It is NOT a trial period. */
  launchDays: 90,
  /** Total initial contract term, including launch; renewed for the same duration. */
  contractMonths: 12,
  postLaunchMonths: 9,
  renewalMonths: 12,
  /** Written notice for any exit and for non-renewal. */
  noticeDays: 30,
  /** Fixed lump sum (launch cost) payable when the owner exits during the first launchDays. Quoted without VAT. */
  launchExitFeeEur: 250,
  /** After launch: exit fee = exitFeeCapMonths × average monthly commission invoiced over this many completed calendar months. */
  exitFeeCapMonths: 2,
  exitFeeAverageMonths: 3,
  /** Monthly statement issued by this day of the following month (all packages). */
  statementDay: 10,
  /** Premium: net payout within these working days of the statement. */
  premiumPayoutWorkingDays: 3,
  /** Other packages: owner pays the invoice within these working days of receipt. */
  invoicePaymentWorkingDays: 5,
  yieldMin: 0.065,
  yieldMax: 0.094,
  activeStaysFallback: 17,
} as const;

export function calculateManagedIncome(input: {
  /** Accommodation revenue only: nightly rate × occupied nights, excluding guest cleaning/linen fees. */
  gross: number;
  channelFees: number;
  utilities: number;
  commissionRate?: number;
  cleaningFromGross?: number;
  otherCosts?: number;
}) {
  const positive = (n: number) => Number.isFinite(n) ? Math.max(0, n) : 0;
  const gross = positive(input.gross);
  const channelFees = positive(input.channelFees);
  const utilities = positive(input.utilities);
  const requested = input.commissionRate ?? MANAGEMENT_POLICY.commissionDefault;
  const commissionRate = Math.min(MANAGEMENT_POLICY.commissionMax, Math.max(MANAGEMENT_POLICY.commissionMin, Number.isFinite(requested) ? requested : MANAGEMENT_POLICY.commissionDefault));
  // Net accommodation receipts exclude guest cleaning fees; owner utilities never reduce this base.
  const commissionBase = Math.max(0, gross - channelFees);
  const managementFee = commissionBase * commissionRate;
  const cleaningFromGross = positive(input.cleaningFromGross ?? 0);
  const ownerIncome = gross - channelFees - utilities - managementFee - cleaningFromGross - positive(input.otherCosts ?? 0);
  return { gross, channelFees, utilities, commissionBase, commissionRate, managementFee, cleaningFromGross, ownerIncome };
}
/** Contract wording aligned with the signed mandate contracts (Variants A/B/C, chapter IV). */
export const contractTermsText = {
  ro: {
    duration: `Contract de ${MANAGEMENT_POLICY.contractMonths} luni în total: primele ${MANAGEMENT_POLICY.launchDays} de zile perioadă inițială de lansare, apoi ${MANAGEMENT_POLICY.postLaunchMonths} luni, cu prelungire automată pentru perioade de ${MANAGEMENT_POLICY.renewalMonths} luni. Perioada de lansare nu este o perioadă de probă.`,
    short: `${MANAGEMENT_POLICY.contractMonths} luni în total: ${MANAGEMENT_POLICY.launchDays} zile lansare, apoi ${MANAGEMENT_POLICY.postLaunchMonths} luni; prelungire pentru perioade de ${MANAGEMENT_POLICY.renewalMonths} luni`,
    exit: `Preaviz scris ${MANAGEMENT_POLICY.noticeDays} de zile. În primele ${MANAGEMENT_POLICY.launchDays} de zile: sumă forfetară fixă de ${MANAGEMENT_POLICY.launchExitFeeEur} EUR + TVA (cost de lansare). După ${MANAGEMENT_POLICY.launchDays} de zile: taxă de ieșire de ${MANAGEMENT_POLICY.exitFeeCapMonths} × comisionul lunar mediu facturat în ultimele ${MANAGEMENT_POLICY.exitFeeAverageMonths} luni calendaristice încheiate. Neprelungirea notificată cu cel puțin ${MANAGEMENT_POLICY.noticeDays} de zile înainte nu atrage nicio taxă.`,
    payment: `Decont până pe ${MANAGEMENT_POLICY.statementDay}. Premium: netul se virează în ${MANAGEMENT_POLICY.premiumPayoutWorkingDays} zile lucrătoare de la decont. Celelalte pachete: factura se achită în ${MANAGEMENT_POLICY.invoicePaymentWorkingDays} zile lucrătoare de la primire.`,
  },
  en: {
    duration: `${MANAGEMENT_POLICY.contractMonths}-month contract in total: the first ${MANAGEMENT_POLICY.launchDays} days are the initial launch period, followed by ${MANAGEMENT_POLICY.postLaunchMonths} months, with automatic renewal for ${MANAGEMENT_POLICY.renewalMonths}-month periods. The launch period is not a trial period.`,
    short: `${MANAGEMENT_POLICY.contractMonths} months total: ${MANAGEMENT_POLICY.launchDays}-day launch, then ${MANAGEMENT_POLICY.postLaunchMonths} months; automatic ${MANAGEMENT_POLICY.renewalMonths}-month renewal`,
    exit: `${MANAGEMENT_POLICY.noticeDays} days' written notice. During the first ${MANAGEMENT_POLICY.launchDays} days: a fixed lump sum of EUR ${MANAGEMENT_POLICY.launchExitFeeEur} + VAT (launch cost). After ${MANAGEMENT_POLICY.launchDays} days: an exit fee of ${MANAGEMENT_POLICY.exitFeeCapMonths} × the average monthly commission invoiced in the last ${MANAGEMENT_POLICY.exitFeeAverageMonths} completed calendar months. Non-renewal notified at least ${MANAGEMENT_POLICY.noticeDays} days in advance carries no fee.`,
    payment: `Statement by the ${MANAGEMENT_POLICY.statementDay}th. Premium: the net is paid out within ${MANAGEMENT_POLICY.premiumPayoutWorkingDays} working days of the statement. Other packages: the invoice is paid within ${MANAGEMENT_POLICY.invoicePaymentWorkingDays} working days of receipt.`,
  },
} as const;
