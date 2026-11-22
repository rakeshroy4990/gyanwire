import { beforeEach, expect, it, vi } from 'vitest';

const replace = vi.fn(() => Promise.resolve());
const route = { query: {} };

vi.mock('vue', async (importOriginal) => ({
  ...(await importOriginal()),
  onMounted: () => {},
  onBeforeUnmount: () => {},
}));

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace }),
}));

vi.mock('../../services/industries.service.js', () => ({
  loadResearchIndustries: vi.fn(async () => ({ catalog: [{ name: 'AI' }, { name: 'GitHub' }] })),
}));

const fetchMustKnow = vi.fn();
vi.mock('../../services/news.service.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMustKnow: (...args) => fetchMustKnow(...args),
}));

const {
  categoriesFromQuery,
  mustKnowQuery,
  seeAllLocation,
  useMustKnow,
} = await import('../useMustKnow.js');

beforeEach(() => {
  replace.mockClear();
  fetchMustKnow.mockReset();
  route.query = {};
});

it('reads categories from the query and writes them back with browse keys', () => {
  expect(categoriesFromQuery({ cat: 'AI, Medical,AI' })).toEqual(['AI', 'Medical']);
  expect(mustKnowQuery({ cat: 'Old', other: '1' }, { sort: 'business', windowDays: 7 }, ['AI']))
    .toEqual({ other: '1', sort: 'business', cat: 'AI' });
});

it('links See all to browse with the current filters', () => {
  expect(seeAllLocation('Medical', { sort: 'popular', windowDays: 7, signals: [], businessOnly: true }))
    .toEqual({ name: 'research', query: { industry: 'Medical', sort: 'popular', window: '7d', business: '1' } });
});

it('loads hero and sections, and reloads when filters change', async () => {
  route.query = { cat: 'AI', window: '1d' };
  fetchMustKnow.mockResolvedValue({
    hero: { title: 'Big news' },
    sections: [{ category: 'AI', items: [{ title: 'Next' }] }],
    freshness: 'fresh',
  });
  const state = useMustKnow();
  expect(state.browse.value.windowDays).toBe(1);
  await state.load();
  expect(fetchMustKnow).toHaveBeenLastCalledWith(expect.objectContaining({
    categories: ['AI'],
    perCategory: 3,
    browse: expect.objectContaining({ windowDays: 1, sort: 'top' }),
  }));
  expect(state.hero.value.title).toBe('Big news');
  expect(state.sections.value).toHaveLength(1);

  state.setBrowse({ sort: 'popular' });
  expect(replace).toHaveBeenCalledWith({ query: { cat: 'AI', sort: 'popular', window: '1d' } });
  expect(fetchMustKnow).toHaveBeenCalledTimes(2);
});

it('shows the server error and clears stale stories', async () => {
  fetchMustKnow.mockRejectedValue(new Error('Unknown category: Nope.'));
  const state = useMustKnow();
  state.hero.value = { title: 'stale' };
  await state.load();
  expect(state.error.value).toBe('Unknown category: Nope.');
  expect(state.hero.value).toBeNull();
  expect(state.isLoading.value).toBe(false);
});
