/**
 * Generează textele finale de remediere afișate în modalul de detalii al
 * alertelor SEO, plus lista de URL-uri afectate (folosită pentru reindexare).
 */

export interface SeoAlertLike {
  alert_type: string;
  alert_key: string;
  title: string;
  severity: string;
  details: Record<string, unknown> | null;
}

const SITE = "https://realtrust.ro";

/** Extrage URL-urile afectate de o alertă, canonicalizate pe domeniul principal. */
export const extractAlertUrls = (alert: SeoAlertLike | null): string[] => {
  if (!alert) return [];
  const out = new Set<string>();
  const push = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return;
    const v = value.trim();
    if (v.startsWith("/")) out.add(`${SITE}${v}`);
    else if (v.startsWith(`${SITE}`)) out.add(v.split("#")[0]);
  };

  const d = alert.details ?? {};
  push(d.path);
  push(d.url);
  const issues = d.issues;
  if (Array.isArray(issues)) {
    for (const issue of issues) {
      if (typeof issue === "string") push(issue);
      else if (issue && typeof issue === "object") {
        const rec = issue as Record<string, unknown>;
        push(rec.url ?? rec.path ?? rec.loc);
      }
    }
  }
  if (alert.alert_key.startsWith("404:")) push(alert.alert_key.slice(4));
  return [...out];
};

export interface RemediationPlan {
  summary: string;
  cause: string;
  steps: string[];
  impact: string;
}

/** Recomandări concrete de remediere, în română, per tip de alertă. */
export const buildRemediationPlan = (alert: SeoAlertLike): RemediationPlan => {
  const d = alert.details ?? {};

  if (alert.alert_type === "not_found") {
    const path = typeof d.path === "string" ? d.path : "URL-ul raportat";
    const hits = Number(d.hits_total ?? d.hits ?? 0);
    const referrer = typeof d.referrer === "string" && d.referrer ? d.referrer : null;
    return {
      summary: `Ruta ${path} a returnat 404 de ${hits || "mai multe"} ori în total și a fost văzută din nou în ultimele 24h.`,
      cause: referrer
        ? `Traficul vine preponderent din ${referrer} — probabil un link intern sau extern rămas către o rută veche.`
        : "Cel mai probabil un link vechi indexat de Google sau o rută redenumită fără redirect.",
      steps: [
        `Verifică dacă există o pagină echivalentă activă pentru ${path}.`,
        `Adaugă o redirecționare 301 în App.tsx (secțiunea de redirect-uri legacy) către noua rută.`,
        referrer
          ? `Actualizează linkul din sursa ${referrer} (dacă este pe site-ul propriu).`
          : "Caută linkuri interne rupte către această rută și corectează-le.",
        "Trimite URL-ul corect la reindexare (butonul „Reindexează URL-urile” de mai jos).",
        "Marchează alerta ca rezolvată după ce ruta răspunde 200 sau 301.",
      ],
      impact:
        hits >= 20
          ? "Impact ridicat: pierdere de trafic organic și semnal negativ de calitate pentru Google."
          : "Impact mediu: risc de crawl budget irosit și experiență proastă pentru vizitatori.",
    };
  }

  if (alert.alert_type === "stale_data") {
    return {
      summary: "Datele de indexare sunt vechi sau lipsesc, deci panoul nu poate spune dacă paginile sunt indexate.",
      cause: "Verificarea Google (snapshot-ul de indexare) nu a mai rulat sau a eșuat.",
      steps: [
        "Rulează verificarea de indexare din Admin → SEO AI și confirmă că apare un snapshot nou.",
        "Dacă eșuează, verifică jurnalul funcției seo-indexing-alerts și accesul la Search Console.",
        "Nu marca alertele de indexare ca rezolvate pe baza datelor vechi.",
      ],
      impact: "Impact mediu: fără date proaspete, problemele reale de indexare rămân invizibile.",
    };
  }

  if (alert.alert_type === "indexing") {
    const issues = Number(d.issues_count ?? 0);
    const checked = Number(d.checked_pages ?? 0);
    const breakdown = Array.isArray(d.breakdown)
      ? (d.breakdown as Array<{ cause?: string; label?: string; count?: number }>)
      : [];
    const causes = new Set(breakdown.map((b) => b.cause));
    const steps: string[] = [];
    if (causes.has("soft_404")) steps.push(
      "Soft 404: pagina răspunde 200 dar Google o vede goală sau inexistentă — fă-o să răspundă 404 real dacă nu există, sau adaugă conținut unic și linkuri interne dacă trebuie indexată.");
    if (causes.has("noindex")) steps.push(
      "Noindex: verifică fiecare URL — dacă noindex e intenționat (admin, filtre, pagini subțiri) lasă-l; dacă a rămas din greșeală, scoate meta robots noindex și retrimite la indexare.");
    if (causes.has("blocked_robots")) steps.push(
      "Robots.txt: scoate blocarea doar pentru paginile publice care trebuie indexate.");
    if (causes.has("redirect")) steps.push(
      "Redirect: verifică lanțul — maximum 2 hopuri, fără buclă, destinație 200 indexabilă cu canonical propriu.");
    if (causes.has("server_error")) steps.push(
      "Eroare server: verifică jurnalul funcției care servește pagina și repară 5xx înainte de reindexare.");
    if (causes.has("crawled_not_indexed") || causes.has("discovered_not_indexed")) steps.push(
      "Necrawlate/neindexate: întărește linkurile interne către pagini, confirmă prezența în sitemap și conținutul unic; nu forța reindexarea repetată.");
    steps.push(
      "Verifică tagul canonical: trebuie să indice URL-ul propriu, pe https://realtrust.ro.",
      "Trimite URL-urile reparate la reindexare (butonul de mai jos), apoi reverifică după 48–72h.");
    return {
      summary: `${issues} din ${checked || "N/A"} pagini verificate au probleme de indexare` +
        (breakdown.length ? ` — ${breakdown.map((b) => `${b.label}: ${b.count}`).join(", ")}.` : "."),
      cause: breakdown.length
        ? "Cauzele sunt cele raportate de Google, defalcate mai sus; fiecare cere altă reparație."
        : "Snapshot vechi, fără defalcare pe cauze — rulează o verificare nouă pentru diagnostic exact.",
      steps,
      impact:
        "Impact ridicat: paginile neindexate nu pot genera trafic organic, indiferent de calitatea conținutului.",
    };
  }

  return {
    summary: alert.title,
    cause: "Tip de alertă necunoscut — verifică datele tehnice de mai jos.",
    steps: [
      "Analizează câmpurile din secțiunea „Detalii tehnice”.",
      "Rulează o reverificare din butonul „Verifică acum”.",
    ],
    impact: "Impact necunoscut.",
  };
};
