import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { rankStanding } from '../deepAnalysisStanding.js';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
const filings = JSON.parse(readFileSync(new URL('../../../../gyanwire-server/src/main/resources/analytics/issuer-filings.json', import.meta.url), 'utf8'));
const stock = filing => ({
  symbol: filing.symbol,
  found: true,
  fundamentals: {
    source: filing.source, sector: filing.sector, industry: filing.industry, as_of_date: filing.period,
    ...filing.metrics,
    metricEvidence: Object.fromEntries(Object.keys(filing.metrics).map(key => [key, {
      period: filing.period, publishedAt: filing.publishedAt, source: filing.source,
      sourceUrl: filing.metricSourceUrls[key] || filing.sourceUrl,
    }])),
  },
});

test('actual Q2 FY27 bank filings produce a current score, three scored peers and source-linked data', () => {
  const current = { ...stock(filings.find(row => row.symbol === 'HDFCBANK')), marketSession: { asOf: '2026-12-27T12:00:00Z' } };
  const peers = filings.filter(row => row.symbol !== 'HDFCBANK').map(stock);
  const ranked = rankStanding({ stock: current, peers });
  expect(ranked.peerCount).toBe(3);
  expect(ranked.score).toEqual(expect.any(Number));
  expect(ranked.comparisonRows).toHaveLength(4);
  expect(ranked.comparisonRows[0].currentScore).toEqual(expect.any(Number));
  expect(ranked.comparisonRows[0].metrics.map(metric => metric.label)).toContain('NIM');
  for (const row of ranked.comparisonRows.slice(1)) {
    expect(row.peerScore).toEqual(expect.any(Number));
    expect(row.currentScore).toBe(ranked.comparisonRows[0].currentScore);
    expect(row.sharedMetrics).toBeGreaterThanOrEqual(6);
    expect(row.metrics.every(metric => metric.period === '2026-09-30' && metric.sourceUrl)).toBe(true);
  }
});

test('when no publication date is available, a provider snapshot shows actual values but does not supply a score', () => {
  const raw = { symbol: 'HDFCBANK', fundamentals: {
    sector: 'Financial Services', industry: 'Banks - Regional', source: 'YAHOO_LIVE_FUNDAMENTALS',
    as_of_date: '2026-09-30', roa_pct: 1.7, pb: 2.3,
  } };
  const current = { ...raw, fundamentals: { sector: 'Financial Services', industry: 'Banks - Regional' }, marketSession: { asOf: '2026-12-27T12:00:00Z' } };
  const ranked = rankStanding({ stock: current, reportedStock: raw, peers: [
    { ...raw, symbol: 'ICICIBANK' }, { ...raw, symbol: 'AXISBANK' }, { ...raw, symbol: 'KOTAKBANK' },
  ] });
  expect(ranked.score).toBeNull();
  expect(ranked.comparisonRows[0].snapshot).toContainEqual(expect.objectContaining({ label: 'P/B', value: '2.3x' }));
  expect(ranked.comparisonRows.slice(1).every(row => row.peerScore == null && row.snapshot.length > 0)).toBe(true);
});

test('dated stock plan retains all three scored filing peers after input evidence gating', () => {
  const current = {
    ...stock(filings[0]), source: 'DUCKDB_YAHOO_CACHE',
    last_raw_close: 859.8, end_date: '2026-12-24', start_date: '2016-12-26',
    cagrPct: 10, annualizedVolPct: 18, maxDrawdownPct: -20, trading_days: 2520,
    marketSession: { asOf: '2026-12-27T12:00:00Z', latestCompletedSession: '2026-12-24' },
  };
  const peers = filings.slice(1).map(stock);
  const plan = buildDeepAnalysisPlan({ stock: current, peers });
  const check = plan.healthChecks.find(row => row.id === 'peerRank');
  expect(check).toMatchObject({ rankEligible: true, hasData: true, score: expect.any(Number), peerCount: 3 });
  expect(check.comparisonRows.map(row => row.symbol)).toEqual(['HDFCBANK', 'ICICIBANK', 'KOTAKBANK', 'AXISBANK']);
  expect(check.comparisonRows[0].currentScore).toBe(79);
  expect(check.score).toBe(79);
  expect(check.statusLabel).toBe('#4 of 4 same-type companies');
  expect(check.switchDecision).toMatchObject({ action: 'No peer-driven switch', switchPct: 0, gap: 3 });
});
