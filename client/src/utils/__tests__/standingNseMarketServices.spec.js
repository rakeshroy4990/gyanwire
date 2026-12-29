import { expect, test } from 'vitest';
import { rankStanding } from '../deepAnalysisStanding.js';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
import { businessTypeFromStock } from '../deepAnalysisBusinessType.js';

// Calculated from the four actual consolidated NSE filings checked in the
// browser; dates and source URLs are supplied per metric by the backend.
const examples = [
  ['CAMS', 10.01, 39.14, 37.32, '2026-10-29', '206807_29102026204153'],
  ['KFINTECH', 29.93, 33.01, 21.30, '2026-10-26', '204497_26102026204416'],
  ['CDSL', 23.70, 52.73, 28.90, '2026-10-31', '207828_31102026154333'],
  ['BSE', 34.10, 64.70, 45.21, '2026-11-04', '209748_04112026191644'],
];
const stock = ([symbol, revenue_yoy_pct, opm_pct, roe_pct, publishedAt, filingId]) => {
  const metrics = { revenue_yoy_pct, opm_pct, roe_pct };
  const source = 'NSE Integrated Financial Filing (Consolidated)';
  return { symbol, found: true, masterSector: 'Financial Services', masterIndustry: 'Capital Markets', fundamentals: {
    ...metrics, source, as_of_date: '2026-09-30',
    metricEvidence: Object.fromEntries(Object.keys(metrics).map(key => [key, {
      source, period: '2026-09-30', publishedAt,
      sourceUrl: 'https://nsearchives.nseindia.in/corporate/ixbrl/INTEGRATED_FILING_INDAS_' + filingId + '_iXBRL_WEB.html',
    }])),
  }};
};
test('CAMS and three actual same-sector filed comparators score without Yahoo metadata', () => {
  const current = { ...stock(examples[0]), marketSession: { asOf: '2026-12-27T12:00:00Z' } };
  const result = rankStanding({ stock: current, peers: examples.slice(1).map(stock) });
  expect(result.peerCount).toBe(3);
  expect(result.sharedPanelSize).toBe(3);
  expect(result.comparisonRows).toHaveLength(4);
  expect(result.comparisonRows[0].currentScore).toBe(76);
  for (const row of result.comparisonRows.slice(1)) {
    expect(row.peerScore).toBeGreaterThan(76);
    expect(row.metrics).toHaveLength(3);
  }
});
test('CAMS uses filed metrics and actual available price history without pausing for filing coverage', () => {
  const current = {
    ...stock(examples[0]), source: 'DUCKDB_YAHOO_CACHE',
    last_raw_close: 720.5, end_date: '2026-12-24', start_date: '2020-10-05',
    cagrPct: null, availableHistoryCagrPct: 18.6, availableHistoryYears: 6.1,
    annualizedVolPct: 34, maxDrawdownPct: -48, trading_days: 1530,
    sma50: 714.85, sma200: 733.41, rsi14: 46.59, sharpe: 0.35,
    marketSession: { asOf: '2026-12-27T12:00:00Z', latestCompletedSession: '2026-12-24' },
  };
  const plan = buildDeepAnalysisPlan({ stock: current, peers: examples.slice(1).map(stock) });
  expect(plan.healthChecks.find(row => row.id === 'peerRank')).toMatchObject({ rankEligible: true, peerCount: 3 });
  expect(plan.overallRating.score).toEqual(expect.any(Number));
});

test('master classifications survive contradictory vendor classification on filing-backed peers', () => {
  const current = { ...stock(examples[0]), marketSession: { asOf: '2026-12-27T12:00:00Z' } };
  const peers = examples.slice(1).map(stock);
  // Reproduces the live KFINTECH row: all three metrics were filed, but
  // the quote's industry label was a conflicting business classification.
  Object.assign(peers[0].fundamentals, { sector: 'Technology', industry: 'Information Technology Services' });
  expect(businessTypeFromStock(peers[0])).toBe('market_services');
  const result = rankStanding({ stock: current, peers });
  expect(result).toMatchObject({ peerCount: 3, sharedPanelSize: 3, score: 76, rankPosition: 4 });
  expect(result.comparisonRows.find(row => row.symbol === 'KFINTECH')).toMatchObject({ peerScore: 89, currentScore: 76, sharedMetrics: 3 });
  expect(businessTypeFromStock({ symbol: 'THERMAX', masterIndustry: 'Industrial Machinery', fundamentals: { sector: 'Industrials' } })).toBe('order_driven');
  expect(businessTypeFromStock({ symbol: 'UNMAPPED', fundamentals: { sector: 'Technology', industry: 'Information Technology Services' } })).toBe('it_software');
});
