import { describe, expect, it } from 'vitest';
import { positionWeight, riskShares, sharesForWeightGap } from '../metrics.js';

describe('positionWeight', () => {
  it('divides value by the whole book', () => {
    expect(positionWeight({ value: 120 }, 1000)).toBeCloseTo(0.12);
  });

  it('returns null when value or the book total is missing', () => {
    expect(positionWeight({ value: null }, 1000)).toBeNull();
    expect(positionWeight({ value: 120 }, 0)).toBeNull();
    expect(positionWeight({ value: 120 }, null)).toBeNull();
  });
});

describe('sharesForWeightGap', () => {
  it('rounds the rupee gap to shares', () => {
    expect(sharesForWeightGap(0.12, 0.10, 1_000_000, 500)).toBe(40);
  });

  it('returns null without a price', () => {
    expect(sharesForWeightGap(0.12, 0.10, 1_000_000, null)).toBeNull();
  });
});

describe('riskShares', () => {
  it('shrinks a two-name covariance at alpha 0.2 and sums to 1', () => {
    const series = {
      AAA: [0.10, -0.10],
      BBB: [0.01, -0.01],
    };
    const shares = riskShares(series, { AAA: 0.5, BBB: 0.5 }, 0.2);
    expect(shares.AAA + shares.BBB).toBeCloseTo(1, 6);
    expect(shares.AAA).toBeCloseTo(0.838461538, 6);
    expect(shares.BBB).toBeCloseTo(0.161538462, 6);
  });

  it('leaves out a name with no return series', () => {
    const shares = riskShares({ AAA: [0.01, -0.01] }, { AAA: 1, BBB: 1 }, 0.2);
    expect(shares.AAA).toBeCloseTo(1, 6);
    expect(shares.BBB).toBeUndefined();
  });
});
