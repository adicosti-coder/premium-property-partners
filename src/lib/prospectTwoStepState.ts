// Starea în doi pași a unui proprietar, derivată din coada WhatsApp și din
// mesaje (Adrian, 22 dec 2026: pagina de proprietari arată unde e fiecare
// în fluxul WhatsApp în doi pași, nu apelul automat).
// Praguri aprobate: contact scor > 60, agenție blocată la 85+, plafon
// 10 prim-contacte/zi, fereastră WhatsApp de 24 de ore de la ultimul răspuns.

export const OWNER_CONTACT_SCORE_THRESHOLD = 60;
export const AGENCY_BLOCK_SCORE = 85;
export const DAILY_FIRST_CONTACT_CAP = 10;
export const STEP1_TEMPLATE = "outreach_disponibilitate_v1";

export interface TwoStepQueueRow {
  prospect_listing_id: string | null;
  template_name: string | null;
  status: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  replied_at: string | null;
  created_at: string | null;
}

export interface TwoStepMessageRow {
  direction: string | null;
  content: string | null;
  button_title: string | null;
  read_at: string | null;
  created_at: string | null;
}

export interface ProspectTwoStepState {
  step1Status: "netrimis" | "programat" | "trimis" | "livrat" | "citit" | "esuat" | "anulat";
  step1SentAt: string | null;
  repliedAt: string | null;
  step2SentAt: string | null;
  step2ReadAt: string | null;
  buttonPressed: string | null;
  refused: boolean;
  agreed: boolean;
  windowExpiresAt: string | null;
  windowOpen: boolean;
  windowExpiringSoon: boolean;
  needsReply: boolean;
  nextAction: string;
}

const ts = (iso: string | null | undefined): number => {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
};

const latest = <T,>(rows: T[], at: (r: T) => string | null): T | null =>
  rows.reduce<T | null>((best, r) => (!best || ts(at(r)) > ts(at(best)) ? r : best), null);

export function deriveTwoStepState(
  queueRows: TwoStepQueueRow[],
  messages: TwoStepMessageRow[],
  opts: { doNotCall?: boolean | null; lifecycleStatus?: string | null; now?: number } = {},
): ProspectTwoStepState {
  const now = opts.now ?? Date.now();
  const step1 = latest(
    queueRows.filter((q) => q.template_name === STEP1_TEMPLATE),
    (q) => q.sent_at || q.created_at,
  );
  const inbound = messages.filter((m) => m.direction === "inbound");
  const outbound = messages.filter((m) => m.direction === "outbound");
  const lastInbound = latest(inbound, (m) => m.created_at);
  const firstReplyAfterStep1 = step1?.sent_at
    ? inbound
        .filter((m) => ts(m.created_at) >= ts(step1.sent_at))
        .sort((a, b) => ts(a.created_at) - ts(b.created_at))[0] ?? null
    : null;
  const repliedAt = step1?.replied_at || firstReplyAfterStep1?.created_at || null;
  const step2 = latest(
    outbound.filter(
      (m) =>
        /preluăm gratuit|Mulțumesc pentru răspuns/.test(m.content || "") &&
        (!repliedAt || ts(m.created_at) >= ts(repliedAt)),
    ),
    (m) => m.created_at,
  );
  const buttonMsg = latest(
    inbound.filter((m) => (m.button_title || "").trim().length > 0),
    (m) => m.created_at,
  );
  const buttonPressed = buttonMsg?.button_title?.trim() || null;
  const refused =
    buttonPressed === "Nu doresc" ||
    opts.lifecycleStatus === "rejected" ||
    (opts.doNotCall === true && !!repliedAt);
  const agreed = buttonPressed === "DA, publicați";

  let step1Status: ProspectTwoStepState["step1Status"] = "netrimis";
  if (step1) {
    if (step1.read_at) step1Status = "citit";
    else if (step1.delivered_at) step1Status = "livrat";
    else if (step1.sent_at) step1Status = "trimis";
    else if (step1.status === "failed") step1Status = "esuat";
    else if (step1.status === "cancelled") step1Status = "anulat";
    else step1Status = "programat";
  }

  const windowExpiresAt = lastInbound?.created_at
    ? new Date(ts(lastInbound.created_at) + 24 * 60 * 60 * 1000).toISOString()
    : null;
  const windowOpen = !!windowExpiresAt && ts(windowExpiresAt) > now;
  const windowExpiringSoon =
    windowOpen && ts(windowExpiresAt) - now < 6 * 60 * 60 * 1000 && !refused && !agreed;
  const lastOutbound = latest(outbound, (m) => m.created_at);
  const needsReply =
    !!lastInbound &&
    windowOpen &&
    !refused &&
    !agreed &&
    (!lastOutbound || ts(lastInbound.created_at) > ts(lastOutbound.created_at));

  let nextAction: string;
  if (refused) nextAction = "Oprit definitiv — nu se mai contactează";
  else if (agreed) nextAction = "Acord primit — de publicat anunțul";
  else if (buttonPressed === "Am o întrebare") nextAction = "De răspuns la întrebare";
  else if (needsReply && !step2) nextAction = "De trimis pasul 2 în fereastra de 24 de ore";
  else if (needsReply) nextAction = "De răspuns proprietarului";
  else if (step2) nextAction = step2.read_at ? "Pasul 2 citit — așteptăm răspunsul" : "Pasul 2 trimis — așteptăm răspunsul";
  else if (repliedAt) nextAction = windowOpen ? "De trimis pasul 2" : "Fereastra închisă — fără mesaj liber";
  else if (step1Status === "programat") nextAction = "Pasul 1 programat";
  else if (step1Status === "esuat") nextAction = "Pasul 1 eșuat — verifică numărul";
  else if (step1Status !== "netrimis") nextAction = "Așteptăm răspunsul la pasul 1";
  else nextAction = "De contactat cu pasul 1";

  return {
    step1Status,
    step1SentAt: step1?.sent_at ?? null,
    repliedAt,
    step2SentAt: step2?.created_at ?? null,
    step2ReadAt: step2?.read_at ?? null,
    buttonPressed,
    refused,
    agreed,
    windowExpiresAt,
    windowOpen,
    windowExpiringSoon,
    needsReply,
    nextAction,
  };
}

export interface EligibleProspectInput {
  isAgency: boolean;
  agencySuspicionScore: number | null;
  leadScore: number | null;
  score: number | null;
  hasPhone: boolean;
  isActive: boolean | null;
  price: number | null;
  size: number | null;
  zone: string | null;
  doNotCall: boolean | null;
  lifecycleStatus: string | null;
  step1SentAt: string | null;
}

/** Eligibil de contactat azi: proprietar verificat, complet, scor > 60,
 *  sub pragul de agenție 85, fără prim contact anterior. */
export function isEligibleToContactToday(p: EligibleProspectInput): boolean {
  if (p.isAgency) return false;
  if (p.agencySuspicionScore != null && p.agencySuspicionScore >= AGENCY_BLOCK_SCORE) return false;
  if ((p.leadScore ?? p.score ?? 0) <= OWNER_CONTACT_SCORE_THRESHOLD) return false;
  if (!p.hasPhone || p.isActive === false || p.doNotCall) return false;
  if (!p.price || !p.size || !p.zone) return false;
  if (p.step1SentAt) return false;
  if (["rejected", "interested", "calling", "expired"].includes(p.lifecycleStatus || "")) return false;
  return true;
}

/** Ziua calendaristică în Europe/Bucharest, pentru contorul zilnic. */
export function bucharestDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function countStep1SentToday(queueRows: TwoStepQueueRow[], now = new Date()): number {
  const today = bucharestDay(now.toISOString());
  const ids = new Set<string>();
  for (const q of queueRows) {
    if (q.template_name !== STEP1_TEMPLATE || !q.sent_at) continue;
    if (bucharestDay(q.sent_at) !== today) continue;
    ids.add(q.prospect_listing_id || q.sent_at);
  }
  return ids.size;
}

/** Vocea intră doar după un răspuns interesat (Adrian, 22 dec 2026):
 *  acord, întrebare sau stare „interested” după răspuns. Niciodată la rece,
 *  niciodată după refuz. */
export function canVoiceCallAfterInterestedReply(
  state: ProspectTwoStepState | null | undefined,
  lifecycleStatus?: string | null,
): boolean {
  if (!state || state.refused) return false;
  if (state.agreed || state.buttonPressed === "Am o întrebare") return true;
  return !!state.repliedAt && lifecycleStatus === "interested";
}
