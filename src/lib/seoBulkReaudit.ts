/** Re-audit în lot pentru panoul SEO: selecția paginilor slabe și filtrul grilei. */
export const LOW_SCORE_THRESHOLD = 70;

export const auditPathOf = (url: string) => {
  try { return new URL(url).pathname.replace(/\/+$/, "") || "/"; } catch { return url; }
};

/** Paginile urmărite cu ultimul scor sub prag; cele fără niciun audit nu intră. Ordonate de la cel mai slab. */
export function lowScoreTargets(urls: string[], scores: Map<string, number>, threshold = LOW_SCORE_THRESHOLD): string[] {
  return urls
    .filter((u) => { const s = scores.get(auditPathOf(u)); return typeof s === "number" && s < threshold; })
    .sort((a, b) => (scores.get(auditPathOf(a)) ?? 0) - (scores.get(auditPathOf(b)) ?? 0));
}

export type TrackedGridFilter = "all" | "weak";

export function filterTrackedUrls(urls: string[], scores: Map<string, number>, mode: TrackedGridFilter, threshold = LOW_SCORE_THRESHOLD) {
  return mode === "weak" ? lowScoreTargets(urls, scores, threshold) : urls;
}

export interface ScoredAudit {
  url: string;
  language: string;
  overall_score: number | null;
  created_at: string;
}

/** Latest valid audit, independent of host spelling, query strings or input order. */
export function latestTrackedAudits<T extends ScoredAudit>(history: T[], urls: string[], language: string): Map<string, T> {
  const paths = new Set(urls.map(auditPathOf));
  const latest = new Map<string, T>();
  for (const audit of history) {
    const path = auditPathOf(audit.url);
    const score = audit.overall_score;
    if (!paths.has(path) || audit.language !== language || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) continue;
    try { if (!/^(www\.)?realtrust\.ro$/.test(new URL(audit.url).hostname)) continue; } catch { continue; }
    if (!Number.isFinite(Date.parse(audit.created_at))) continue;
    const previous = latest.get(path);
    if (!previous || Date.parse(audit.created_at) > Date.parse(previous.created_at)) latest.set(path, audit);
  }
  return latest;
}

export interface BatchAuditResult { url: string; before: number | null; score: number | null; error: string | null }

/** A missing score is a failure, never a successful audit. Stop only between requests. */
export async function runAuditBatch(
  urls: string[], scores: Map<string, number>,
  worker: (url: string) => Promise<number | null>,
  options: { shouldStop: () => boolean; onStart: (url: string, index: number) => void; onResult: (result: BatchAuditResult) => void; wait: () => Promise<void> },
) {
  const results: BatchAuditResult[] = [];
  for (const [index, url] of urls.entries()) {
    if (options.shouldStop()) break;
    options.onStart(url, index);
    let score: number | null = null;
    let error: string | null = null;
    try {
      score = await worker(url);
      if (score === null || !Number.isFinite(score) || score < 0 || score > 100) throw new Error("Niciun scor valid salvat");
    } catch {
      score = null;
      error = "Audit nefinalizat: reîncearcă această pagină.";
    }
    const result = { url, before: scores.get(auditPathOf(url)) ?? null, score, error };
    results.push(result);
    options.onResult(result);
    if (index < urls.length - 1 && !options.shouldStop()) await options.wait();
  }
  return results;
}
