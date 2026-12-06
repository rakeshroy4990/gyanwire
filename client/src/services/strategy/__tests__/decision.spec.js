import { describe, expect, it } from 'vitest';
import { decide } from '../decision.js';
import { BALANCED } from '../thresholds.js';

function input(overrides) {
  return {
    weight: 0.08,
    price: 100,
    quantity: 10,
    riskShare: null,
    gateFailed: null,
    thesisBroken: false,
    belowStop: null,
    score: null,
    priceAboveFvHigh: null,
    mos: null,
    wStar: 0.10,
    rewardToRisk: null,
    trend: null,
    daysToExit: null,
    confidence: 'low',
    thresholds: BALANCED,
    previous: null,
    ...overrides,
  };
}

describe('decide', () => {
  it('trims when weight is over the cap, before any other rule', () => {
    const result = decide(input({
      weight: 0.12,
      gateFailed: true,
      score: 90,
      mos: 0.30,
      rewardToRisk: 3,
      trend: 'uptrend',
      daysToExit: 1,
      confidence: 'high',
    }));
    expect(result.call).toBe('TRIM');
    expect(result.rule).toBe('weight-cap');
  });

  it('trims when risk share is over its cap', () => {
    expect(decide(input({ weight: 0.08, riskShare: 0.21 })).call).toBe('TRIM');
    expect(decide(input({ weight: 0.08, riskShare: 0.21 })).rule).toBe('risk-share-cap');
  });

  it('does not wait for hysteresis on a cap breach', () => {
    const result = decide(input({
      weight: 0.12,
      score: 72,
      previous: { call: 'HOLD', score: 70 },
    }));
    expect(result.call).toBe('TRIM');
  });

  it('reviews when the quality gate failed', () => {
    expect(decide(input({ gateFailed: true, score: 80 })).call).toBe('REVIEW');
  });

  it('exits when the gate failed, the close is under the stop, and the score is under 40', () => {
    expect(decide(input({ gateFailed: true, belowStop: true, score: 39 })).call).toBe('EXIT');
  });

  it('trims when the price is above fair-value high', () => {
    expect(decide(input({ priceAboveFvHigh: true, score: 80 })).rule).toBe('valuation-stretch');
  });

  it('adds only when every add condition holds and confidence is not low', () => {
    const ready = input({
      weight: 0.05,
      gateFailed: false,
      score: 74,
      mos: 0.16,
      wStar: 0.10,
      rewardToRisk: 2.1,
      trend: 'uptrend',
      daysToExit: 1,
      confidence: 'high',
    });
    expect(decide(ready).call).toBe('ADD');
    expect(decide({ ...ready, confidence: 'low' }).call).toBe('HOLD');
    expect(decide({ ...ready, trend: 'downtrend' }).call).toBe('HOLD');
    expect(decide({ ...ready, mos: 0.14 }).call).toBe('HOLD');
    expect(decide({ ...ready, score: null }).call).toBe('HOLD');
  });

  it('holds when the snapshot has weight inside the cap and the other inputs are missing', () => {
    const result = decide(input());
    expect(result.call).toBe('HOLD');
    expect(result.rule).toBe('fall-through');
  });

  it('keeps the stored call when the score moves fewer than 5 points', () => {
    const result = decide(input({
      score: 73,
      gateFailed: false,
      mos: 0.20,
      rewardToRisk: 3,
      trend: 'uptrend',
      daysToExit: 1,
      confidence: 'high',
      wStar: 0.10,
      weight: 0.05,
      previous: { call: 'HOLD', score: 70 },
    }));
    expect(result.call).toBe('HOLD');
    expect(result.rule).toBe('hysteresis');
  });

  it('accepts a new call when the score moves 5 points', () => {
    const result = decide(input({
      score: 75,
      gateFailed: false,
      mos: 0.20,
      rewardToRisk: 3,
      trend: 'uptrend',
      daysToExit: 1,
      confidence: 'high',
      wStar: 0.10,
      weight: 0.05,
      previous: { call: 'HOLD', score: 70 },
    }));
    expect(result.call).toBe('ADD');
  });
});
