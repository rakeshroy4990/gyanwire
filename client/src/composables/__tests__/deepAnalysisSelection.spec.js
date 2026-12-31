import { expect, test, vi } from 'vitest';
import { useQuantAnalytics } from '../useQuantAnalytics.js';
import { fetchSavedStockPeers, fetchStock10YAnalytics, fetchCurrentStockQuote, generateDeepAnalysisMemo } from '../../services/analytics.service.js';

vi.mock('../../services/analytics.service.js', async importOriginal => ({
  ...(await importOriginal()),
  fetchStock10YAnalytics: vi.fn(),
  fetchCurrentStockQuote: vi.fn(),
  fetchSavedStockPeers: vi.fn().mockResolvedValue([]),
  fetchSectorAggregation: vi.fn().mockResolvedValue(null),
  generateDeepAnalysisMemo: vi.fn(),
  askQuantRag: vi.fn(),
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

test('refuses a response for another exchange or listing ID even with the same ticker', async () => {
  const analytics = useQuantAnalytics();
  const selected = { listingId: 21, exchange: 'NSE', isin: 'INE040A01034' };
  fetchStock10YAnalytics.mockReset().mockResolvedValueOnce({
    found: true, symbol: 'HDFCBANK', listingId: 22, exchange: 'BSE', isin: selected.isin,
  }).mockResolvedValueOnce({ found: true, symbol: 'HDFCBANK', ...selected });
  await analytics.loadStock10Y('HDFCBANK', 10, selected);
  expect(analytics.stock10Y.value).toBeNull();
  expect(analytics.error.value).toContain('did not match');
  await analytics.loadStock10Y('HDFCBANK', 10, selected);
  expect(analytics.stock10Y.value).toMatchObject(selected);
});

test('refuses incorrect issuer identity even when the ticker and exchange agree', async () => {
  const analytics = useQuantAnalytics();
  fetchStock10YAnalytics.mockReset().mockResolvedValueOnce({
    found: true, symbol: 'HDFCBANK', listingId: 21, exchange: 'NSE', isin: 'INEWRONG',
  });
  await analytics.loadStock10Y('HDFCBANK', 10, { listingId: 21, exchange: 'NSE', isin: 'INE040A01034' });
  expect(analytics.stock10Y.value).toBeNull();
  expect(analytics.error.value).toContain('did not match');
});

test('quote refresh only updates the active listing and clears the quote on web failure', async () => {
  const session = { latestCompletedSession: '2026-12-28' };
  const first = { found: true, symbol: 'A', listingId: 1, exchange: 'NSE', marketSession: session, currentQuote: { status: 'ok', price: 123 } };
  const second = { ...first, symbol: 'B', listingId: 2, currentQuote: { status: 'ok', price: 200 } };
  fetchStock10YAnalytics.mockReset().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const pending = deferred();
  fetchCurrentStockQuote.mockReset().mockReturnValueOnce(pending.promise);
  const analytics = useQuantAnalytics();
  await analytics.loadStock10Y('A');
  const refresh = analytics.refreshCurrentQuote();
  await analytics.loadStock10Y('B');
  pending.resolve({ status: 'ok', price: 999 });
  await refresh;
  expect(analytics.stock10Y.value.currentQuote.price).toBe(200);
  fetchCurrentStockQuote.mockRejectedValueOnce(new Error('offline'));
  await analytics.refreshCurrentQuote();
  expect(analytics.stock10Y.value.currentQuote).toEqual({ status: 'missing' });
  expect(analytics.stock10Y.value.symbol).toBe('B');
});

test('venue switch rejects late results even after a failed second request', async () => {
  const a = useQuantAnalytics();
  const delayed = deferred();
  fetchStock10YAnalytics.mockReset().mockReturnValueOnce(delayed.promise).mockRejectedValueOnce(new Error('offline'));
  const old = a.loadStock10Y('S', 10, { listingId: 1, exchange: 'NSE' });
  await a.loadStock10Y('S', 3, { listingId: 2, exchange: 'BSE' });
  delayed.resolve({ symbol:'S', found:true, listingId:1, exchange:'NSE' });
  await old;
  expect(a.stock10Y.value).toBeNull();
  expect(a.error.value).toBe('offline');
});
test('failed peers can retry without clearing the stock', async () => {
  const a = useQuantAnalytics();
  fetchStock10YAnalytics.mockResolvedValueOnce({symbol:'S',found:true});
  await a.loadStock10Y('S');
  fetchSavedStockPeers.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce([]);
  await a.loadPeerStocks(['P']);
  expect(a.peerState.value).toBe('failed');
  expect(a.stock10Y.value.symbol).toBe('S');
  await a.loadPeerStocks(['P']);
  expect(a.peerState.value).toBe('empty');
});

test('10 changing stocks clears a delayed assistant answer',async()=>{
  const previous=deferred();
  const {askQuantRag}=await import('../../services/analytics.service.js');
  askQuantRag.mockReturnValueOnce(previous.promise);
  const a=useQuantAnalytics();
  const pending=a.queryRag('test','A');
  a.clearStockSelection();
  previous.resolve({answer:'A'});
  await pending;
  expect(a.ragAnswer.value).toBeNull();
});

test('peer background updates preserve available rows, retry failed polls and stop after completion', async () => {
  vi.useFakeTimers();
  try {
    const cached = {symbol:'A',found:true,fundamentals:{pe:12},peerRefreshStatus:'complete'};
    const missing = {symbol:'B',found:true,peerRefreshStatus:'queued'};
    const enriched = {...missing,peerRefreshStatus:'complete',fundamentals:{pb:2}};
    fetchSavedStockPeers.mockReset().mockResolvedValueOnce([cached,missing])
      .mockRejectedValueOnce(new Error('temporary failure')).mockResolvedValueOnce([cached,enriched]);
    const analytics=useQuantAnalytics();
    await analytics.loadPeerStocks([],10,{symbol:'SELF',listingId:1});
    expect(analytics.peerStocks.value).toEqual([cached,missing]);
    expect(analytics.loading.value).toBe(false);
    expect(analytics.peerState.value).toBe('ready');
    await vi.advanceTimersByTimeAsync(3000);
    expect(analytics.peerStocks.value).toEqual([cached,missing]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(analytics.peerStocks.value).toEqual([cached,enriched]);
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetchSavedStockPeers).toHaveBeenCalledTimes(3);
    analytics.clearStockSelection();
  } finally { vi.useRealTimers(); }
});

test('switching stocks cancels background peer updates',async()=>{
  vi.useFakeTimers();
  try {
    const old=deferred();
    const analytics=useQuantAnalytics();
    fetchSavedStockPeers.mockReset().mockResolvedValueOnce([{symbol:'A',found:true,peerRefreshStatus:'queued'}])
      .mockReturnValueOnce(old.promise).mockResolvedValueOnce([{symbol:'B',found:true}]);
    await analytics.loadPeerStocks(['A']);
    await vi.advanceTimersByTimeAsync(3000);
    await analytics.loadPeerStocks(['B']);
    old.resolve([{symbol:'A',found:true,peerRefreshStatus:'complete'}]);
    await Promise.resolve();
    expect(analytics.peerStocks.value).toEqual([{symbol:'B',found:true}]);
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetchSavedStockPeers).toHaveBeenCalledTimes(3);
    analytics.clearStockSelection();
  } finally { vi.useRealTimers(); }
});
