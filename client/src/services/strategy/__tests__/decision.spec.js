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
  it('reviews a failed quality gate even when the weight is high', () => {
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
    expect(result.call).toBe('REVIEW');
    expect(result.rule).toBe('quality-or-thesis');
  });

  it('does not trim on weight alone', () => {
    const result = decide(input({ weight: 0.2 }));
    expect(result.call).not.toBe('TRIM');
    expect(result.rule).not.toBe('weight-cap');
  });

  it('reviews when the price is above the analyst target', () => {
    const result = decide(input({
      weight: 0.113,
      price: 1200,
      analystTarget: 1100,
      score: 72,
      previous: { call: 'HOLD', score: 70 },
    }));
    expect(result.call).toBe('REVIEW');
    expect(result.rule).toBe('above-analyst-target');
  });

  it('does not trim on risk share alone', () => {
    const result = decide(input({ weight: 0.08, riskShare: 0.21 }));
    expect(result.call).not.toBe('TRIM');
    expect(result.rule).not.toBe('risk-share-cap');
  });

  it('does not treat a high weight as a breach that skips hysteresis', () => {
    const result = decide(input({
      weight: 0.12,
      score: 72,
      previous: { call: 'HOLD', score: 70 },
    }));
    expect(result.call).toBe('HOLD');
  });

  it('reviews when the quality gate failed', () => {
    expect(decide(input({ gateFailed: true, score: 80 })).call).toBe('REVIEW');
  });

  it('exits when the gate failed, the close is under the stop, and the score is under 40', () => {
    expect(decide(input({ gateFailed: true, belowStop: true, score: 39 })).call).toBe('EXIT');
  });

  it('does not trim just because a model fair value is below the price', () => {
    const result = decide(input({ priceAboveFvHigh: true, score: 80 }));
    expect(result.call).not.toBe('TRIM');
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
