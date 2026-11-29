import { describe, expect, it } from 'vitest';
import {
  collectionCountLabel,
  filterCollections,
  keptLabel,
  planLine,
  progressPercent,
} from '../collectionView.js';

const rows = [
  { id: '1', title: 'FDA rule', why: 'Labs must file', source: 'fda.gov', industry: 'Health', stage: 'kept' },
  { id: '2', title: 'Santa rally', planLabel: 'Quick short', stage: 'plan', source: 'cnbc.com' },
  { id: '3', title: 'Menaka Raman', stage: 'ideas', industry: 'Media' },
];

describe('collection shelf', () => {
  it('filters by stage and by the story, not by a dumped plan title alone', () => {
    expect(filterCollections(rows, { stage: 'plan' }).map((row) => row.id)).toEqual(['2']);
    expect(filterCollections(rows, { stage: 'kept', query: 'labs' }).map((row) => row.id)).toEqual(['1']);
    expect(filterCollections(rows, { query: 'quick short' }).map((row) => row.id)).toEqual(['2']);
    expect(filterCollections(rows, { stage: 'ideas', query: 'fda' })).toEqual([]);
  });

  it('says when the story was kept, and how far a plan has gone', () => {
    const now = Date.parse('2026-11-29T12:00:00Z');
    expect(keptLabel('2026-11-29T01:00:00Z', now)).toBe('Today');
    expect(keptLabel('2026-11-28T01:00:00Z', now)).toBe('Yesterday');
    expect(keptLabel('2026-11-20T01:00:00Z', now)).toBe('9 days ago');
    expect(keptLabel('nope')).toBe('');
    expect(planLine(0, 6)).toBe('Plan ready');
    expect(planLine(2, 6)).toBe('2 of 6 done');
    expect(planLine(6, 6)).toBe('Finished');
    expect(progressPercent(2, 6)).toBe(33);
    expect(progressPercent(0, 0)).toBe(0);
    expect(collectionCountLabel(1)).toBe('1 collection');
    expect(collectionCountLabel(4)).toBe('4 collections');
  });
});
