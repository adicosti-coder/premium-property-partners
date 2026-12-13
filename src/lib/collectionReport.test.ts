import { describe, expect, it } from 'vitest';
import { buildCollectionRows } from '../../supabase/functions/scrape-prospects/collectionReport';

const canonical = (label: string) => (label.toLowerCase().includes('olx') ? 'OLX' : label);
const base = { runId: 'r1', triggeredBy: 'cron', startedAt: '2026-12-13T16:00:00Z', finishedAt: '2026-12-13T16:02:00Z', canonical };

describe('collection report per source', () => {
  it('reports new, updated and rejected listings separately for each source', () => {
    const rows = buildCollectionRows({
      ...base,
      tallies: {
        OLX: { new: 2, updated: 3, rejected: { firma_sau_agentie: 25, duplicat_deja_in_baza: 4 } },
        Publi24: { new: 1, updated: 0, rejected: {} },
      },
      platformReport: { 'olx.ro': { searches: 2, cards: 34, failures: 0, last_error: null } },
      savedRows: [],
    });
    const olx = rows.find((r) => r.source_platform === 'OLX')!;
    expect(olx).toMatchObject({ new_listings: 2, updated_listings: 3, rejected_listings: 29, searches: 2, cards_found: 34 });
    expect(olx.rejected_breakdown).toEqual({ firma_sau_agentie: 25, duplicat_deja_in_baza: 4 });
    expect(rows.find((r) => r.source_platform === 'Publi24')).toMatchObject({ new_listings: 1, rejected_listings: 0 });
  });

  it('counts saved listings excluded as agencies as rejected, and keeps private ones as accepted', () => {
    const [olx] = buildCollectionRows({
      ...base,
      tallies: { OLX: { new: 3, updated: 0, rejected: {} } },
      platformReport: {},
      savedRows: [
        { source_platform: 'OLX', data_quality_status: 'agency', median_eligible: false },
        { source_platform: 'OLX', data_quality_status: 'ok', median_eligible: true },
        { source_platform: 'OLX', data_quality_status: 'incomplete', median_eligible: false },
      ],
    });
    expect(olx.new_listings).toBe(3);
    expect(olx.rejected_listings).toBe(1);
    expect(olx.rejected_breakdown).toEqual({ agentie_exclusa_din_catalog: 1 });
    expect(olx.saved_quality).toEqual({ agency: 1, ok: 1, incomplete: 1, median_eligible: 1 });
  });

  it('still reports a source that was searched but brought nothing, with its error', () => {
    const [olx] = buildCollectionRows({
      ...base, tallies: {}, savedRows: [],
      platformReport: { OLX: { searches: 1, cards: 0, failures: 1, last_error: 'OLX: HTTP 403' } },
    });
    expect(olx).toMatchObject({ source_platform: 'OLX', new_listings: 0, updated_listings: 0, rejected_listings: 0, failures: 1, last_error: 'OLX: HTTP 403' });
  });
});
