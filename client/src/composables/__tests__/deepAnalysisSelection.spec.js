import { expect, test, vi } from 'vitest';
import { useQuantAnalytics } from '../useQuantAnalytics.js';
import { fetchSavedStockPeers, fetchStock10YAnalytics, generateDeepAnalysisMemo } from '../../services/analytics.service.js';

vi.mock('../../services/analytics.service.js', async importOriginal => ({
  ...(await importOriginal()),
  fetchStock10YAnalytics: vi.fn(),
  fetchSavedStockPeers: vi.fn().mockResolvedValue([]),
  fetchSectorAggregation: vi.fn().mockResolvedValue(null),
  generateDeepAnalysisMemo: vi.fn(),
}));

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('02-B rapid A to B to A keeps the latest stock revision', async () => {
  const oldA = deferred();
  const oldB = deferred();
  const currentA = { symbol: 'A', found: true, revision: 3 };
  fetchStock10YAnalytics.mockReset()
    .mockReturnValueOnce(oldA.promise).mockReturnValueOnce(oldB.promise)
    .mockResolvedValueOnce(currentA);
  const analytics = useQuantAnalytics();
  const first = analytics.loadStock10Y('A');
  const second = analytics.loadStock10Y('B');
  await analytics.loadStock10Y('A');
  oldB.resolve({ symbol: 'B', found: true, revision: 2 });
  oldA.resolve({ symbol: 'A', found: true, revision: 1 });
  await Promise.all([first, second]);
  expect(analytics.stock10Y.value).toEqual(currentA);
});

test('02-B delayed peer requests cannot overwrite newer peers', async () => {
  const previous = deferred();
  const current = { symbol: 'B', found: true };
  fetchSavedStockPeers.mockReset().mockReturnValueOnce(previous.promise).mockResolvedValueOnce([current]);
  const analytics = useQuantAnalytics();
  const oldLoad = analytics.loadPeerStocks(['A']);
  await analytics.loadPeerStocks(['B']);
  previous.resolve([{ symbol: 'A', found: true }]);
  await oldLoad;
  expect(analytics.peerStocks.value).toEqual([current]);
});

test('02-B changing selection clears attached data and discards a late memo', async () => {
  const previous = deferred();
  fetchStock10YAnalytics.mockReset().mockResolvedValue({ symbol: 'A', found: true });
  fetchSavedStockPeers.mockReset().mockResolvedValue([{ symbol: 'A', found: true }]);
  generateDeepAnalysisMemo.mockReset().mockReturnValueOnce(previous.promise);
  const analytics = useQuantAnalytics();
  await analytics.loadStock10Y('A');
  await analytics.loadPeerStocks(['A']);
  const memo = analytics.runDeepMemo('A');
  analytics.clearStockSelection();
  expect(analytics.stock10Y.value).toBeNull();
  expect(analytics.peerStocks.value).toEqual([]);
  previous.resolve({ executiveSummary: 'Previous stock' });
  await memo;
  expect(analytics.deepMemo.value).toBeNull();
});

test('standing discovers peers for a selected stock with no holding or reference candidates', async () => {
  const peer = { symbol: 'PEER', found: true, fundamentals: { sector: 'Chemicals' } };
  fetchSavedStockPeers.mockReset().mockResolvedValue([peer]);
  const analytics = useQuantAnalytics();
  await analytics.loadPeerStocks([], 10, { symbol: 'SEARCHED', fundamentals: { sector: 'Chemicals' } });
  expect(fetchSavedStockPeers).toHaveBeenCalledWith([], 10, 'SEARCHED', 'Chemicals');
  expect(analytics.peerStocks.value).toEqual([peer]);
});
