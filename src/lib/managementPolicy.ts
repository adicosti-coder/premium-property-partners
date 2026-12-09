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
  /** Any early-exit fee (during or after launch) is capped at this many average monthly commissions. */
  exitFeeCapMonths: 2,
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
    exit: `Preaviz scris ${MANAGEMENT_POLICY.noticeDays} de zile. În lansare: comisioanele rămase până la ${MANAGEMENT_POLICY.launchDays} de zile, proporțional, plafonate la ${MANAGEMENT_POLICY.exitFeeCapMonths} comisioane lunare medii. După lansare: taxă de ieșire anticipată plafonată la ${MANAGEMENT_POLICY.exitFeeCapMonths} comisioane lunare medii. Neprelungirea notificată cu cel puțin ${MANAGEMENT_POLICY.noticeDays} de zile înainte nu atrage nicio taxă.`,
    payment: `Decont până pe ${MANAGEMENT_POLICY.statementDay}. Premium: netul se virează în ${MANAGEMENT_POLICY.premiumPayoutWorkingDays} zile lucrătoare de la decont. Celelalte pachete: factura se achită în ${MANAGEMENT_POLICY.invoicePaymentWorkingDays} zile lucrătoare de la primire.`,
  },
  en: {
    duration: `${MANAGEMENT_POLICY.contractMonths}-month contract in total: the first ${MANAGEMENT_POLICY.launchDays} days are the initial launch period, followed by ${MANAGEMENT_POLICY.postLaunchMonths} months, with automatic renewal for ${MANAGEMENT_POLICY.renewalMonths}-month periods. The launch period is not a trial period.`,
    short: `${MANAGEMENT_POLICY.contractMonths} months total: ${MANAGEMENT_POLICY.launchDays}-day launch, then ${MANAGEMENT_POLICY.postLaunchMonths} months; automatic ${MANAGEMENT_POLICY.renewalMonths}-month renewal`,
    exit: `${MANAGEMENT_POLICY.noticeDays} days' written notice. During launch: the remaining commissions up to day ${MANAGEMENT_POLICY.launchDays}, pro rata, capped at ${MANAGEMENT_POLICY.exitFeeCapMonths} average monthly commissions. After launch: an early-exit fee capped at ${MANAGEMENT_POLICY.exitFeeCapMonths} average monthly commissions. Non-renewal notified at least ${MANAGEMENT_POLICY.noticeDays} days in advance carries no fee.`,
    payment: `Statement by the ${MANAGEMENT_POLICY.statementDay}th. Premium: the net is paid out within ${MANAGEMENT_POLICY.premiumPayoutWorkingDays} working days of the statement. Other packages: the invoice is paid within ${MANAGEMENT_POLICY.invoicePaymentWorkingDays} working days of receipt.`,
  },
} as const;
