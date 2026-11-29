import { expect, it } from 'vitest';
import {
  browseFromQuery,
  browseToQuery,
  hasBrowseQuery,
  isDefaultBrowse,
  mergeBrowseQuery,
  normalizeBrowse,
} from '../newsBrowseQuery.js';
import { DEFAULT_BROWSE } from '../news.service.js';

it('round-trips browse options through the route query', () => {
  const browse = { sort: 'popular', signals: ['launch', 'funding'], windowDays: 30, businessOnly: true, minImpact: 50 };
  const query = browseToQuery(browse);
  expect(query).toEqual({ sort: 'popular', signal: 'launch,funding', window: '30d', business: '1', minImpact: '50' });
  expect(browseFromQuery(query)).toEqual(normalizeBrowse(browse));
});

it('omits defaults and drops unknown values', () => {
  expect(browseToQuery(DEFAULT_BROWSE)).toEqual({});
  expect(isDefaultBrowse(DEFAULT_BROWSE)).toBe(true);
  expect(browseFromQuery({ sort: 'loudest', signal: 'gossip,funding', window: '14d', minImpact: '500' })).toEqual({
    sort: 'top',
    signals: ['funding'],
    windowDays: 7,
    businessOnly: false,
    minImpact: 100,
    mustKnow: false,
  });
});

it('keeps must-know as a feed filter', () => {
  expect(browseToQuery({ ...DEFAULT_BROWSE, mustKnow: true })).toEqual({ must: '1' });
  expect(browseFromQuery({ must: '1' }).mustKnow).toBe(true);
  expect(hasBrowseQuery({ must: '1' })).toBe(true);
});

it('keeps other query keys when merging', () => {
  const merged = mergeBrowseQuery({ industry: 'AI', sort: 'newest', q: 'x' }, { sort: 'top', windowDays: 1 });
  expect(merged).toEqual({ industry: 'AI', q: 'x', window: '1d' });
  expect(hasBrowseQuery({ industry: 'AI' })).toBe(false);
  expect(hasBrowseQuery({ business: '1' })).toBe(true);
});

it('respects a different default window', () => {
  const weekDefaults = { ...DEFAULT_BROWSE, windowDays: 7 };
  expect(browseToQuery({ ...DEFAULT_BROWSE, windowDays: 7 }, weekDefaults)).toEqual({});
  expect(browseFromQuery({}, weekDefaults).windowDays).toBe(7);
});
