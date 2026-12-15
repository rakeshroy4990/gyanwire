import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/analytics.service.js', () => ({
  fetchAnalyticsConfig: vi.fn(),
  fetchAvailableSymbols: vi.fn(),
  fetchStock10YAnalytics: vi.fn(),
  fetchSectorAggregation: vi.fn(),
  runStockScreener: vi.fn(),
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

import { fetchSectorAggregation, fetchStock10YAnalytics } from '../../services/analytics.service.js';
import { useQuantAnalytics } from '../useQuantAnalytics.js';

describe('useQuantAnalytics sector aggregation deduplication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
