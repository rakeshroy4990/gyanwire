import { describe, expect, it } from 'vitest';
import { nextUsageReset, resetLabel } from '../usageReset.js';

describe('nextUsageReset', () => {
  it('returns the next UTC midnight', () => {
    const reset = nextUsageReset(new Date('2026-11-28T18:30:00Z'));
    expect(reset.toISOString()).toBe('2026-11-29T00:00:00.000Z');
  });

  it('rolls over month ends', () => {
    expect(nextUsageReset(new Date('2026-11-30T23:59:00Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('resetLabel', () => {
  it('counts whole hours up to the reset', () => {
    expect(resetLabel(new Date('2026-11-28T18:30:00Z'), 'en-GB')).toMatch(/^Resets in about 6 hours, at /);
  });

  it('says within the hour near midnight UTC', () => {
    expect(resetLabel(new Date('2026-11-28T23:40:00Z'), 'en-GB')).toMatch(/^Resets within the hour/);
  });
});
