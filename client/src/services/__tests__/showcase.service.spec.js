import { describe, expect, it } from 'vitest';
import { EXAMPLE_SHOWCASE, normalizeShowcase } from '../showcase.service.js';

describe('normalizeShowcase', () => {
  it('drops items without a story or idea title', () => {
    const out = normalizeShowcase([
      { story: { title: '' }, idea: { title: 'x' } },
      { story: { title: 'Story' }, idea: {} },
      null,
      ...EXAMPLE_SHOWCASE,
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].story.title).toBe(EXAMPLE_SHOWCASE[0].story.title);
  });

  it('fills missing fields with empty strings and caps steps at three', () => {
    const [item] = normalizeShowcase([
      { story: { title: 'S' }, idea: { title: 'I' }, steps: ['a', '', 'b', 'c', 'd'] },
    ]);
    expect(item.idea.price).toBe('');
    expect(item.story.source).toBe('');
    expect(item.steps).toEqual(['a', 'b', 'c']);
  });

  it('returns an empty list for bad input', () => {
    expect(normalizeShowcase(undefined)).toEqual([]);
    expect(normalizeShowcase({})).toEqual([]);
  });
});
