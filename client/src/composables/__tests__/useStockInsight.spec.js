import { describe, expect, it } from 'vitest';
import { shouldApplyResponse } from '../useStockInsight.js';

describe('useStockInsight stale-response rule', () => {
  it('ignores a response when a newer request id is active', () => {
    expect(shouldApplyResponse(2, 1)).toBe(false);
    expect(shouldApplyResponse(2, 2)).toBe(true);
    expect(shouldApplyResponse(5, 5)).toBe(true);
  });
});
