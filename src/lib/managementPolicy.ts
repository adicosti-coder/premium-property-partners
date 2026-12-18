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
  /** Fixed launch-cost recovery (not a penalty) when the owner exits during the first launchDays; quoted without VAT. After launch there is no exit fee. */
  launchExitFeeEur: 250,
  /** Monthly statement issued by this day of the following month (all packages). */
  statementDay: 10,
  /** Premium: net payout within these working days of the statement. */
  premiumPayoutWorkingDays: 3,
  /** Other packages: owner pays the invoice within these working days of receipt. */
  invoicePaymentWorkingDays: 5,
  yieldMin: 0.065,
  yieldMax: 0.094,
  activeStaysFallback: 19,
  /** Setup/onboarding is EUR 0, as promised on the site; nothing is payable at signing for onboarding. */
  setupFeeEur: 0,
} as const;

/**
 * The only approved management packages (Adrian, 2026-12-18). Contracts may
 * use exactly one of these commissions, each quoted + VAT; any other
 * commission is invalid and must be rejected, never silently defaulted.
 */
export const MANAGEMENT_PACKAGES = [
  { name: "Starter", commissionPercent: 15 },
  { name: "Esențial", commissionPercent: 18 },
  { name: "Standard", commissionPercent: 20 },
  { name: "Premium", commissionPercent: 25 },
] as const;

export type ManagementPackage = (typeof MANAGEMENT_PACKAGES)[number];
export type ManagementPackageName = ManagementPackage["name"];

/** Returns the approved package for a commission percent (15/18/20/25), or null for anything else. */
export function managementPackageForPercent(percent: unknown): ManagementPackage | null {
  const value =
    typeof percent === "number" || typeof percent === "string" ? Number(percent) : NaN;
  if (!Number.isFinite(value)) return null;
  return MANAGEMENT_PACKAGES.find((p) => p.commissionPercent === value) ?? null;
}

export function isApprovedCommissionPercent(percent: unknown): boolean {
  return managementPackageForPercent(percent) !== null;
}

/**
 * Professional photos are split 50/50 owner/RealTrust at every package and
 * are never included free. Totals are EUR + VAT by room count (3 means 3+
 * rooms); the owner's half goes into the first monthly statement (Premium:
 * retained from the sums owed to the owner), never paid at signing.
 */
export const PHOTO_SESSION_GRID = [
  { rooms: 1, label: "Studio / 1 cameră", totalEur: 150, ownerShareEur: 75 },
  { rooms: 2, label: "2 camere", totalEur: 200, ownerShareEur: 100 },
  { rooms: 3, label: "3+ camere", totalEur: 300, ownerShareEur: 150 },
] as const;

export type PhotoSessionTier = (typeof PHOTO_SESSION_GRID)[number];

/** Grid tier for a room count: 1, 2, or 3+ (any integer >= 3); null when invalid. */
export function photoSessionForRooms(rooms: unknown): PhotoSessionTier | null {
  const value =
    typeof rooms === "number" || typeof rooms === "string" ? Number(rooms) : NaN;
  if (!Number.isInteger(value) || value < 1) return null;
  return PHOTO_SESSION_GRID.find((t) => t.rooms === Math.min(value, 3)) ?? null;
}

/** Owner's 50% photo share in EUR + VAT for a room count, or null when invalid. */
export function photoOwnerShareEur(rooms: unknown): number | null {
  return photoSessionForRooms(rooms)?.ownerShareEur ?? null;
}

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
    exit: `Preaviz scris ${MANAGEMENT_POLICY.noticeDays} de zile. În primele ${MANAGEMENT_POLICY.launchDays} de zile: ${MANAGEMENT_POLICY.launchExitFeeEur} EUR + TVA, sumă fixă care recuperează costurile de lansare suportate efectiv (configurare listări, fotografii, onboarding), nu o penalitate; nu se datorează la culpa RealTrust, la neîndeplinirea repetată a angajamentelor, la forță majoră de peste 60 de zile, la vânzarea dovedită a apartamentului sau la neprelungirea la termen. După ${MANAGEMENT_POLICY.launchDays} de zile: denunțare fără nicio taxă de ieșire. Neprelungirea notificată cu cel puțin ${MANAGEMENT_POLICY.noticeDays} de zile înainte nu atrage nicio taxă.`,
    payment: `Decont până pe ${MANAGEMENT_POLICY.statementDay}. Premium: netul se virează în ${MANAGEMENT_POLICY.premiumPayoutWorkingDays} zile lucrătoare de la decont. Celelalte pachete: factura se achită în ${MANAGEMENT_POLICY.invoicePaymentWorkingDays} zile lucrătoare de la primire.`,
  },
  en: {
    duration: `${MANAGEMENT_POLICY.contractMonths}-month contract in total: the first ${MANAGEMENT_POLICY.launchDays} days are the initial launch period, followed by ${MANAGEMENT_POLICY.postLaunchMonths} months, with automatic renewal for ${MANAGEMENT_POLICY.renewalMonths}-month periods. The launch period is not a trial period.`,
    short: `${MANAGEMENT_POLICY.contractMonths} months total: ${MANAGEMENT_POLICY.launchDays}-day launch, then ${MANAGEMENT_POLICY.postLaunchMonths} months; automatic ${MANAGEMENT_POLICY.renewalMonths}-month renewal`,
    exit: `${MANAGEMENT_POLICY.noticeDays} days' written notice. During the first ${MANAGEMENT_POLICY.launchDays} days: EUR ${MANAGEMENT_POLICY.launchExitFeeEur} + VAT, a fixed sum recovering the launch costs actually incurred (listing setup, photos, onboarding), not a penalty; it is not due in case of RealTrust's fault, repeated failure to meet its commitments, force majeure lasting over 60 days, a proven sale of the apartment or timely non-renewal. After ${MANAGEMENT_POLICY.launchDays} days: termination with no exit fee. Non-renewal notified at least ${MANAGEMENT_POLICY.noticeDays} days in advance carries no fee.`,
    payment: `Statement by the ${MANAGEMENT_POLICY.statementDay}th. Premium: the net is paid out within ${MANAGEMENT_POLICY.premiumPayoutWorkingDays} working days of the statement. Other packages: the invoice is paid within ${MANAGEMENT_POLICY.invoicePaymentWorkingDays} working days of receipt.`,
  },
} as const;
