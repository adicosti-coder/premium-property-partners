// Jurnalul de decizii WhatsApp per conversație (Adrian, 24 dec 2026).
//
// După PR #181/#182 variantele greșite sunt blocate la poarta unică, dar o
// blocare corectă și o tăcere defectă arătau la fel în Admin: nu exista dovada
// că pasul corect a plecat (text exact + link de previzualizare + butoanele
// trimise + livrare), iar blocările nu aveau jurnal. Aici fiecare încercare
// de trimitere prin poarta comună se salvează în `wa_decision_log` cu ruta,
// clasificarea, decizia gărdei și motivul în română, iar trei situații ridică
// alertă în `automation_anomalies` (vizibilă în Admin → Astăzi):
//   1. garda a blocat și pasul 2 aprobat nu a plecat;
//   2. refuz fără do-not-contact scris;
//   3. fereastra de 24 de ore expiră în sub 4 ore și proprietarul așteaptă.
// Jurnalul e best-effort: o eroare de scriere nu blochează trimiterea, dar se
// vede în logurile funcției, nu trece în tăcere.
//
// Auto-confirmare la livrare (27 dec 2026, cazul Valentina; 30 dec 2026,
// cazul George): mesajul cu text
// exact aprobat de Adrian a plecat în fereastră după blocarea de ritm, dar
// anomalia „fereastra expiră în sub 4 ore” a rămas deschisă până la curățarea
// manuală. Când un mesaj aprobat (sau corecția aprobată) e înregistrat
// `sent`, anomaliile deschise ale aceleiași conversații care descriau exact
// această așteptare se confirmă singure, cu audit reversibil. Refuzul fără
// do-not-contact NU se confirmă la trimitere: dovada lui e scrierea DNC.
import { logAudit } from "./auditLog.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

export type WaDecision = "allowed" | "blocked" | "sent" | "failed" | "alert";

export type WaDecisionAlertKind =
  | "blocked_without_step2"
  | "refusal_without_dnc"
  | "consent_granted_not_published"
  | "window_under_4h";

export interface WaDecisionEntry {
  conversationId?: string | null;
  phone?: string | null;
  /** Ruta care a încercat trimiterea (funcția/poarta), nu textul mesajului. */
  route: string;
  classification?: string | null;
  decision: WaDecision;
  reasonCode?: string | null;
  autoKind?: string | null;
  templateName?: string | null;
  messageText?: string | null;
  buttons?: readonly { id?: string; title?: string }[] | null;
  waMessageId?: string | null;
  windowExpiresAt?: string | null;
  step2Sent?: boolean | null;
  hasDnc?: boolean | null;
  awaitingReply?: boolean | null;
  details?: Record<string, unknown>;
}

const REASONS_RO: Record<string, string> = {
  two_step_step2_incomplete:
    "Pasul 2 a fost blocat: lipseau butoanele aprobate sau textul aprobat.",
  owner_refused:
    "Mesaj automat blocat: ultimul răspuns al proprietarului este un refuz.",
  dnc: "Mesaj automat blocat: numărul este pe lista do-not-contact.",
  rate_limit_24h:
    "Mesaj automat blocat: ritmul de maximum un mesaj automat la 24 de ore.",
  intro_already_sent:
    "Mesaj automat blocat: un mesaj intro a plecat deja către acest număr.",
  refusal_closing_already_sent:
    "Închiderea de refuz a plecat deja o dată; nu se repetă.",
  outside_24h_window_no_template:
    "Mesaj netrimis: fereastra de 24 de ore e închisă și nu s-a folosit un șablon aprobat.",
  no_phone: "Mesaj automat blocat: conversația nu are număr de telefon valid.",
  window_under_4h:
    "Fereastra de 24 de ore expiră în sub 4 ore și proprietarul așteaptă răspuns.",
  refusal_without_dnc:
    "Proprietarul a refuzat, dar numărul nu este încă pe lista do-not-contact.",
  consent_granted_not_published:
    "Consimțământul proprietarului e acordat, dar publicarea/confirmarea e blocată sau pagina lipsește.",
  blocked_without_step2:
    "Garda a blocat mesajul, iar pasul 2 aprobat nu a plecat încă.",
  step2_preview_mismatch:
    "Pasul 2 a fost blocat: linkul de previzualizare nu este al anunțului conversației (alt anunț al aceluiași număr).",
  step2_preview_unverified:
    "Pasul 2 a fost blocat: anunțul conversației nu a putut fi dovedit din rândul pasului 1, deci previzualizarea nu e verificabilă.",
  correction_before_step2:
    "Corecția a fost blocată: pasul 2 nu a plecat încă.",
  correction_not_approved_shape:
    "Corecția a fost blocată: nu are forma aprobată (corecție-continuare, linkul corect al anunțului conversației, butoanele exacte).",
  correction_already_sent:
    "Corecția aprobată a plecat deja o dată; nu se repetă.",
  approved_message_already_sent:
    "Mesajul aprobat de Adrian a plecat deja o dată cu același text; nu se repetă.",
  approved_message_not_approved_shape:
    "Mesajul aprobat a fost blocat: lipsește textul exact sau are butoane neaprobate.",
};

/** Motivul deciziei, în română, pentru Admin și raport. */
export function waDecisionReasonRo(reasonCode?: string | null): string {
  const code = String(reasonCode ?? "").trim();
  if (!code) return "Fără motiv înregistrat.";
  if (REASONS_RO[code]) return REASONS_RO[code];
  if (code.startsWith("two_step_step2_only:")) {
    const kind = code.slice("two_step_step2_only:".length) || "necunoscut";
    return `Mesaj automat blocat înainte de pasul 2 (variantă neaprobată: ${kind}); singurul mesaj de continuare permis este pasul 2 aprobat cu butoane.`;
  }
  if (code.startsWith("conversation_")) {
    return `Mesaj automat blocat: conversația este în starea „${code.slice("conversation_".length)}”.`;
  }
  if (code.startsWith("meta_")) {
    return "Meta a respins trimiterea; detaliul tehnic este în jurnal.";
  }
  return `Decizie înregistrată cu motivul intern „${code}”.`;
}

/** Butoanele trimise, normalizate exact cum pleacă la Meta (max 3). */
export function normalizeSentButtons(
  buttons?: readonly { id?: string; title?: string }[] | null,
): { id: string; title: string }[] {
  return (buttons ?? []).slice(0, 3).map((b) => ({
    id: String(b?.id ?? "").slice(0, 256),
    title: String(b?.title ?? "").slice(0, 20),
  })).filter((b) => b.id || b.title);
}

/** Linkul de previzualizare/estimare din text, dacă există. */
export function extractPreviewUrl(text?: string | null): string | null {
  const m = String(text ?? "").match(/https:\/\/realtrust\.ro\/[^\s)]+/i);
  return m ? m[0].replace(/[.,;]+$/, "") : null;
}

export const WINDOW_ALERT_MS = 4 * 3_600_000;

/**
 * Alertele unei decizii, determinist. O blocare two-step înseamnă prin
 * construcție că pasul 2 nu a plecat; refuzul ajuns la gardă fără DNC scris
 * înseamnă că oprirea definitivă nu e încă înregistrată; fereastra sub 4 ore
 * contează doar cât proprietarul așteaptă sau mesajul tocmai a fost blocat.
 */
export function waDecisionAlerts(
  entry: WaDecisionEntry,
  nowMs: number = Date.now(),
): WaDecisionAlertKind[] {
  const alerts: WaDecisionAlertKind[] = [];
  const reason = String(entry.reasonCode ?? "");
  if (
    entry.decision === "blocked" &&
    (reason.startsWith("two_step_") || reason.startsWith("step2_preview_")) &&
    entry.step2Sent !== true
  ) {
    alerts.push("blocked_without_step2");
  }
  if (reason === "owner_refused" && entry.hasDnc !== true) {
    alerts.push("refusal_without_dnc");
  }
  if (entry.decision === "alert" && reason === "refusal_without_dnc") {
    alerts.push("refusal_without_dnc");
  }
  // Cazul Sorlea: consimțământ granted, dar confirmarea blocată de DNC și
  // pagina nepublicată — zero anomalii ascundea un caz real.
  if (reason === "consent_granted_not_published" || reason === "consent_granted_blocked_dnc") {
    alerts.push("consent_granted_not_published");
  }
  const expires = entry.windowExpiresAt
    ? Date.parse(entry.windowExpiresAt)
    : NaN;
  const under4h = Number.isFinite(expires) &&
    expires > nowMs && expires - nowMs <= WINDOW_ALERT_MS;
  if (
    under4h &&
    (entry.awaitingReply === true || entry.decision === "blocked" ||
      reason === "window_under_4h")
  ) {
    alerts.push("window_under_4h");
  }
  return [...new Set(alerts)];
}

/** Mesajele cu text exact aprobat de Adrian, trimise prin poarta comună. */
export const WA_APPROVED_SEND_KINDS = [
  "owner_message_approved",
  "owner_correction_approved",
] as const;

/**
 * Anomaliile pe care livrarea unui mesaj aprobat le rezolvă în fapt:
 * așteptarea din fereastra sub 4 ore și blocarea fără continuare. Refuzul
 * fără do-not-contact rămâne deschis până la scrierea DNC, iar o trimitere
 * automată obișnuită sau eșuată nu confirmă nimic.
 */
/** Închiderile politicoase de refuz, o singură dată per conversație. */
export const WA_REFUSAL_CLOSING_KINDS = [
  "owner_two_step_optout",
  "quick_no",
  "quick_stop",
] as const;

export function waDecisionAutoAckKinds(
  entry: WaDecisionEntry,
): WaDecisionAlertKind[] {
  if (entry.decision !== "sent" || !entry.conversationId) return [];
  const kind = String(entry.autoKind ?? "");
  // Cazul George (30 dec 2026): pasul 2 blocat corect după refuz, apoi
  // închiderea de refuz livrată și citită — anomalia blocked_without_step2
  // descrie o așteptare care nu mai există, se confirmă singură.
  if ((WA_REFUSAL_CLOSING_KINDS as readonly string[]).includes(kind)) {
    return ["blocked_without_step2"];
  }
  if (!(WA_APPROVED_SEND_KINDS as readonly string[]).includes(kind)) return [];
  return ["window_under_4h", "blocked_without_step2"];
}

/**
 * Confirmă anomaliile deschise ale conversației, cu audit reversibil.
 * Idempotent: doar rândurile cu acknowledged_at gol.
 */
export async function autoAckWaDecisionAnomalies(
  sb: Sb,
  conversationId: string,
  kinds: readonly WaDecisionAlertKind[],
  details: Record<string, unknown> = {},
): Promise<number> {
  let acked = 0;
  for (const kind of kinds) {
    try {
      const metric = `wa.decision.${kind}:${conversationId}`;
      const { data: open } = await sb.from("automation_anomalies")
        .select("*").eq("metric", metric).is("acknowledged_at", null)
        .limit(10);
      for (const anomaly of open ?? []) {
        const { error } = await sb.from("automation_anomalies")
          .update({ acknowledged_at: new Date().toISOString() })
          .eq("id", anomaly.id).is("acknowledged_at", null);
        if (error) throw error;
        acked += 1;
        await logAudit(sb, {
          action: "automation_anomaly_auto_acknowledged_on_delivery",
          actor_label: "system",
          entity_type: "automation_anomaly",
          entity_id: anomaly.id,
          details: {
            metric,
            conversation_id: conversationId,
            ...details,
            old_row: anomaly,
            restore:
              "Goliți acknowledged_at pe rândul anomaliei pentru a o redeschide.",
          },
        });
      }
    } catch (e) {
      console.warn(
        `[wa-decision-log] auto-confirmarea ${kind} a eșuat:`,
        (e as Error).message,
      );
    }
  }
  return acked;
}

/**
 * La callback-ul Meta delivered/read al închiderii de refuz, confirmă
 * anomalia blocked_without_step2 a conversației (cazul George). Mesajul se
 * identifică după wa_message_id și tipul înregistrat la trimitere; orice
 * alt mesaj sau stare nu confirmă nimic. Best-effort, nu aruncă.
 */
export async function autoAckBlockedWithoutStep2OnRefusalDelivery(
  sb: Sb,
  waMessageId: string,
  state: string,
): Promise<number> {
  if (state !== "delivered" && state !== "read") return 0;
  try {
    const { data: msg } = await sb.from("wa_messages")
      .select("conversation_id, tool_call")
      .eq("wa_message_id", waMessageId).maybeSingle();
    const autoKind = String(msg?.tool_call?.auto_reply ?? "");
    if (!msg?.conversation_id) return 0;
    if (
      !(WA_REFUSAL_CLOSING_KINDS as readonly string[]).includes(autoKind)
    ) return 0;
    return await autoAckWaDecisionAnomalies(
      sb,
      msg.conversation_id,
      ["blocked_without_step2"],
      { auto_kind: autoKind, wa_message_id: waMessageId, delivery_state: state },
    );
  } catch (e) {
    console.warn(
      "[wa-decision-log] auto-confirmarea la livrarea refuzului a eșuat:",
      (e as Error).message,
    );
    return 0;
  }
}

const ALERT_SEVERITY: Record<WaDecisionAlertKind, string> = {
  blocked_without_step2: "critical",
  refusal_without_dnc: "critical",
  consent_granted_not_published: "critical",
  window_under_4h: "warning",
};

/**
 * Salvează decizia și ridică alertele (o singură anomalie neconfirmată per
 * conversație și tip, în 24 de ore). Nu aruncă niciodată: jurnalul nu are
 * voie să blocheze trimiterea, dar eșecul lui se scrie în log.
 */
export async function logWaDecision(
  sb: Sb,
  entry: WaDecisionEntry,
): Promise<{
  logged: boolean;
  alerts: WaDecisionAlertKind[];
  autoAcknowledged: number;
}> {
  const buttons = normalizeSentButtons(entry.buttons);
  const reasonRo = waDecisionReasonRo(entry.reasonCode);
  let logged = false;
  try {
    const { error } = await sb.from("wa_decision_log").insert({
      conversation_id: entry.conversationId ?? null,
      phone_normalized: entry.phone ?? null,
      route: entry.route,
      classification: entry.classification ?? entry.autoKind ?? null,
      decision: entry.decision,
      reason_code: entry.reasonCode ?? null,
      reason_ro: reasonRo,
      auto_kind: entry.autoKind ?? null,
      template_name: entry.templateName ?? null,
      message_text: entry.messageText ?? null,
      preview_url: extractPreviewUrl(entry.messageText),
      buttons_sent: buttons,
      wa_message_id: entry.waMessageId ?? null,
      window_expires_at: entry.windowExpiresAt ?? null,
      details: entry.details ?? {},
    });
    if (error) throw error;
    logged = true;
  } catch (e) {
    console.warn(
      "[wa-decision-log] scrierea jurnalului a eșuat:",
      (e as Error).message,
    );
  }

  const alerts = waDecisionAlerts(entry);
  for (const kind of alerts) {
    try {
      const metric = `wa.decision.${kind}:${entry.conversationId ?? "necunoscut"}`;
      const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
      const { data: existing } = await sb.from("automation_anomalies")
        .select("id").eq("metric", metric).is("acknowledged_at", null)
        .gte("created_at", since).limit(1);
      if (existing?.length) continue;
      const { error } = await sb.from("automation_anomalies").insert({
        metric,
        observed: 1,
        baseline: 0,
        delta_pct: null,
        severity: ALERT_SEVERITY[kind],
        notified: false,
        context: {
          conversation_id: entry.conversationId ?? null,
          route: entry.route,
          auto_kind: entry.autoKind ?? null,
          reason_code: entry.reasonCode ?? null,
          message: waDecisionReasonRo(kind),
          window_expires_at: entry.windowExpiresAt ?? null,
        },
      });
      if (error) throw error;
    } catch (e) {
      console.warn(
        `[wa-decision-log] alerta ${kind} nu a putut fi ridicată:`,
        (e as Error).message,
      );
    }
  }
  // Auto-confirmare la livrare: doar anomaliile deschise ale acestei
  // conversații, create înainte de trimitere, cu rândul vechi în audit
  // (reversibil: acknowledged_at se poate goli din nou). Best-effort, ca
  // restul jurnalului — mesajul a plecat deja, nu-l blocăm retroactiv.
  const autoAcknowledged = entry.conversationId
    ? await autoAckWaDecisionAnomalies(
      sb,
      entry.conversationId,
      waDecisionAutoAckKinds(entry),
      { auto_kind: entry.autoKind ?? null, wa_message_id: entry.waMessageId ?? null },
    )
    : 0;
  return { logged, alerts, autoAcknowledged };
}
