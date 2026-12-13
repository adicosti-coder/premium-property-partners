// Per-run, per-source collection report: what each portal brought in, refreshed and turned away.
export type SourceTally = { new: number; updated: number; rejected: Record<string, number> };
export type PlatformStats = { searches: number; cards: number; failures: number; last_error: string | null };
export type SavedRow = { source_platform: string | null; data_quality_status: string | null; median_eligible: boolean | null };

/** Rows saved but turned away by the database quality rules count as rejected, with the rule as reason. */
const SAVED_REJECT_REASON: Record<string, string> = {
  agency: 'agentie_exclusa_din_catalog', junk: 'calitate_respins', duplicate: 'duplicat', stale: 'vechi_peste_90_zile',
};

export function buildCollectionRows(input: {
  runId: string; triggeredBy: string; startedAt: string; finishedAt: string;
  tallies: Record<string, SourceTally>;
  platformReport: Record<string, PlatformStats>;
  savedRows: SavedRow[];
  canonical: (label: string) => string;
  providerStats?: Record<string, unknown>;
}) {
  const sources = new Map<string, {
    tally: SourceTally; stats: PlatformStats; quality: Record<string, number>;
  }>();
  const slot = (label: string) => {
    const key = input.canonical(label);
    if (!sources.has(key)) sources.set(key, {
      tally: { new: 0, updated: 0, rejected: {} },
      stats: { searches: 0, cards: 0, failures: 0, last_error: null }, quality: {},
    });
    return sources.get(key)!;
  };
  for (const [label, t] of Object.entries(input.tallies)) {
    const s = slot(label);
    s.tally.new += t.new; s.tally.updated += t.updated;
    for (const [reason, n] of Object.entries(t.rejected)) s.tally.rejected[reason] = (s.tally.rejected[reason] ?? 0) + n;
  }
  for (const [label, rep] of Object.entries(input.platformReport)) {
    const s = slot(label);
    s.stats.searches += rep.searches; s.stats.cards += rep.cards; s.stats.failures += rep.failures;
    if (rep.last_error) s.stats.last_error = rep.last_error;
  }
  for (const row of input.savedRows) {
    const s = slot(row.source_platform || 'Necunoscut');
    const status = row.data_quality_status || 'neevaluat';
    s.quality[status] = (s.quality[status] ?? 0) + 1;
    if (row.median_eligible) s.quality.median_eligible = (s.quality.median_eligible ?? 0) + 1;
    const reason = SAVED_REJECT_REASON[status];
    if (reason) s.tally.rejected[reason] = (s.tally.rejected[reason] ?? 0) + 1;
  }
  return [...sources.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([source, s]) => ({
    run_id: input.runId, triggered_by: input.triggeredBy, started_at: input.startedAt, finished_at: input.finishedAt,
    source_platform: source,
    new_listings: s.tally.new, updated_listings: s.tally.updated,
    rejected_listings: Object.values(s.tally.rejected).reduce((a, b) => a + b, 0),
    rejected_breakdown: s.tally.rejected, saved_quality: s.quality,
    searches: s.stats.searches, cards_found: s.stats.cards, failures: s.stats.failures, last_error: s.stats.last_error,
    provider_stats: input.providerStats?.[source] ?? null,
  }));
}
