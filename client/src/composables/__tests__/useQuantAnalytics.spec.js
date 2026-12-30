import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/analytics.service.js', () => ({
  fetchAnalyticsConfig: vi.fn(),
  fetchAvailableSymbols: vi.fn(),
  resolveAnalyticsSymbol: vi.fn(),
  fetchStock10YAnalytics: vi.fn(),
  fetchSectorAggregation: vi.fn(),
  runStockScreener: vi.fn(),
  fetchGyanwireRecommendations: vi.fn(),
  fetchDailyQuantReport: vi.fn(),
  fetchMultiFactorScoreboard: vi.fn(),
  runQuantBacktest: vi.fn(),
  askQuantRag: vi.fn(),
  generateDeepAnalysisMemo: vi.fn(),
  fetchSignalLedger: vi.fn(),
  fetchTaxLotDiagnostics: vi.fn(),
  fetchPrivacyConsent: vi.fn(),
  updatePrivacyConsent: vi.fn(),
  requestDpdpErasure: vi.fn(),
}));

import { runStockScreener, fetchGyanwireRecommendations, fetchMultiFactorScoreboard, fetchSectorAggregation, fetchStock10YAnalytics } from '../../services/analytics.service.js';
import { useQuantAnalytics } from '../useQuantAnalytics.js';

describe('useQuantAnalytics sector aggregation deduplication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ties filter colours to submitted criteria, not the editable form', async () => {
    let resolve;
    runStockScreener.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const qa = useQuantAnalytics();
    const criteria = { minRoePct: 15 };
    const pending = qa.loadScreener(criteria);
    criteria.minRoePct = 40;
    resolve({ results: [{ symbol: 'TEST', roe_pct: 20 }] });
    await pending;
    expect(qa.screenerResult.value.appliedCriteria).toEqual({ minRoePct: 15 });
    expect(qa.screenerResult.value.results[0].roe_pct).toBe(20);
  });

  it('fetches sector aggregation once per session across multiple stock switches and clears on reset', async () => {
    fetchStock10YAnalytics.mockImplementation(async (symbol) => ({ symbol, found: true, cagrPct: 14.2 }));
    fetchSectorAggregation.mockResolvedValue({ totalRowsScanned: 40000, buckets: [{ sector: 'IT' }] });

    const qa = useQuantAnalytics();
    await qa.loadStock10Y('RELIANCE', 10);
    await qa.loadStock10Y('TCS', 10);
    await qa.loadStock10Y('INFY', 5);

    expect(fetchStock10YAnalytics).toHaveBeenCalledTimes(3);
    expect(fetchSectorAggregation).toHaveBeenCalledTimes(1);

    qa.reset();
    expect(qa.sectorAgg.value).toBeNull();
    await qa.loadStock10Y('ZOMATO', 10);
    expect(fetchSectorAggregation).toHaveBeenCalledTimes(2);
  });

  it('loads Gyanwire recommendations through the analytics service and clears them on reset', async () => {
    fetchGyanwireRecommendations.mockResolvedValue({
      minRatingExclusive: 70,
      limit: 10,
      years: 10,
      count: 1,
      results: [{ symbol: 'INFY', sector: 'IT', overallRating: 86 }],
    });
    fetchMultiFactorScoreboard.mockResolvedValue({ scores: [] });

    const qa = useQuantAnalytics();
    await qa.loadGyanwireRecommendations();

    expect(fetchGyanwireRecommendations).toHaveBeenCalledTimes(1);
    expect(fetchGyanwireRecommendations).toHaveBeenCalledWith('balanced');
    expect(qa.recommendationsResult.value.results[0].symbol).toBe('INFY');

    qa.reset();
    expect(qa.recommendationsResult.value).toBeNull();
  });

  it('refreshes the scoreboard with recommendations so Open Plan can use the same peer-rank check', async () => {
    fetchGyanwireRecommendations.mockResolvedValue({
      minRatingExclusive: 70,
      limit: 10,
      years: 10,
      count: 1,
      results: [{ symbol: 'INFY', sector: 'IT', overallRating: 86 }],
    });
    fetchMultiFactorScoreboard.mockResolvedValue({
      scores: [{ symbol: 'INFY', compositeScore: 88 }],
    });

    const qa = useQuantAnalytics();
    await qa.loadGyanwireRecommendations();

    expect(fetchMultiFactorScoreboard).toHaveBeenCalled();
    expect(qa.scoreboard.value.scores[0].compositeScore).toBe(88);
  });

  it('keeps the latest year window when an older history request finishes last', async () => {
    let resolveOneYear;
    fetchStock10YAnalytics.mockImplementation((symbol, years) => {
      if (years === 1) {
        return new Promise((resolve) => {
          resolveOneYear = () => resolve({ symbol, found: true, yearsRequested: 1 });
        });
      }
      return Promise.resolve({ symbol, found: true, yearsRequested: years });
    });
    fetchSectorAggregation.mockResolvedValue({ buckets: [] });

    const qa = useQuantAnalytics();
    const first = qa.loadStock10Y('RELIANCE', 1);
    await qa.loadStock10Y('RELIANCE', 10);
    resolveOneYear();
    await first;

    expect(qa.stock10Y.value.yearsRequested).toBe(10);
    expect(qa.loading.value).toBe(false);
  });

  it('clears a previous recommendations list when a later load fails', async () => {
    fetchGyanwireRecommendations
      .mockResolvedValueOnce({
        minRatingExclusive: 70,
        limit: 10,
        years: 10,
        count: 1,
        results: [{ symbol: 'INFY', sector: 'IT', overallRating: 86 }],
      })
      .mockRejectedValueOnce(new Error('Unable to score recommendations right now.'));

    const qa = useQuantAnalytics();
    await qa.loadGyanwireRecommendations();
    expect(qa.recommendationsResult.value.results[0].symbol).toBe('INFY');

    await qa.loadGyanwireRecommendations();
    expect(qa.recommendationsResult.value).toBeNull();
    expect(qa.error.value).toContain('Unable to score recommendations right now.');
  });
});
