import { describe, expect, it } from 'vitest';
import { DEMO_BUDGETS, DEMO_FORMATS, formatLabel } from '../publishableDemo.js';

describe('formatLabel', () => {
  it('names each plan format', () => {
    expect(DEMO_FORMATS.map((row) => row.id)).toEqual([
      'short_vertical',
      'linkedin_post',
      'youtube_long',
      'carousel',
    ]);
    expect(formatLabel('carousel')).toBe('Carousel');
    expect(formatLabel('missing')).toBe('Short vertical');
    expect(DEMO_BUDGETS.map((row) => row.value)).toEqual([240, 480, 960]);
  });
});
