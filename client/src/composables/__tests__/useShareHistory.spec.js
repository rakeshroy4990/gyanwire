import { beforeEach, expect, it, vi } from 'vitest';

const fetchKiteHistory = vi.fn();
const fetchTickertapeHistory = vi.fn();

vi.mock('../../services/kite.service.js', () => ({
  fetchKiteHistory: (...args) => fetchKiteHistory(...args),
}));

vi.mock('../../services/tickertape.service.js', () => ({
  fetchTickertapeHistory: (...args) => fetchTickertapeHistory(...args),
}));

const { useShareHistory } = await import('../useShareHistory.js');

beforeEach(() => {
  fetchKiteHistory.mockReset();
  fetchTickertapeHistory.mockReset();
});

it('keeps the latest share history when an earlier load finishes last', async () => {
  let finishFirst;
  fetchTickertapeHistory
    .mockImplementationOnce(() => new Promise((resolve) => {
      finishFirst = resolve;
    }))
    .mockResolvedValueOnce({
      events: [{ symbol: 'TCS', side: 'sell', quantity: 2, price: 220, pnl: 40, recordedAt: '2026-12-03T10:00:00Z' }],
    });

  const history = useShareHistory();
  const first = history.load('tickertape', 'INFY');
  const second = history.load('tickertape', 'TCS');
  await second;
  finishFirst({
    events: [{ symbol: 'INFY', side: 'buy', quantity: 5, price: 130, pnl: null, recordedAt: '2026-12-02T10:00:00Z' }],
  });
  await first;

  expect(history.events.value.map((row) => row.symbol)).toEqual(['TCS']);
  expect(history.loading.value).toBe(false);
  expect(history.error.value).toBe('');
});
