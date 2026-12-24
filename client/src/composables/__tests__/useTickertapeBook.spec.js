import { beforeEach, expect, it, vi } from 'vitest';

const push = vi.fn(() => Promise.resolve());
const route = { name: 'kite-history-share', query: {}, params: { symbol: 'INFY' } };

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
}));

const { useTickertapeBook } = await import('../useTickertapeBook.js');

beforeEach(() => {
  push.mockClear();
  route.name = 'kite-history-share';
  route.query = {};
  route.params = { symbol: 'INFY' };
});

it('leaves a share history page for History when switching to mutual funds', () => {
  const { select } = useTickertapeBook();
  select('funds');
  expect(push).toHaveBeenCalledWith({
    name: 'kite-history',
    params: {},
    query: { book: 'funds' },
  });
});

it('still leaves an analyst page for Holdings when switching to mutual funds', () => {
  route.name = 'tickertape-analyst';
  const { select } = useTickertapeBook();
  select('funds');
  expect(push).toHaveBeenCalledWith({
    name: 'tickertape-holdings',
    params: {},
    query: { book: 'funds' },
  });
});
