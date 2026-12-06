import { describe, expect, it } from 'vitest';
import { buildSpreadBlock, buildSummaryViewModel } from '../summaryViewModel.js';

describe('buildSpreadBlock / spread view-model', () => {
  it('normal case: equal split under the soft-cap ceiling', () => {
    const spread = buildSpreadBlock({
      extraHoldingsCount: 13,
      newMoneyInr: 3694133,
      capPct: 7,
      coveragePct: 28.2,
      rows: [
        { symbol: 'HDFCBANK', value: 500000, sector: 'Financial Services' },
        { symbol: 'INFY', value: 500000, sector: 'Information Technology' },
      ],
      portfolioValueInr: 10_000_000,
    });

    expect(spread.extraHoldingsCount).toBe(13);
    expect(spread.newMoneyInr).toBe(3694133);
    expect(spread.perHoldingInr).toBe(Math.floor(3694133 / 13));
    expect(spread.capAmountInr).toBe(Math.floor(0.07 * (10_000_000 + 3694133)));
    expect(spread.perHoldingWasCapped).toBe(false);
    expect(spread.heldSymbols).toEqual(['HDFCBANK', 'INFY']);
    expect(spread.mappedSectorWeights['Financial Services']).toBe(50);
    expect(spread.mappedSectorWeights['Information Technology']).toBe(50);
    expect(spread.coveragePct).toBe(28.2);
  });

  it('extraHoldingsCount = 0 yields perHoldingInr 0', () => {
    const spread = buildSpreadBlock({
      extraHoldingsCount: 0,
      newMoneyInr: 100000,
      portfolioValueInr: 1_000_000,
      capPct: 7,
    });
    expect(spread.perHoldingInr).toBe(0);
    expect(spread.perHoldingWasCapped).toBe(false);
  });

  it('caps per-holding amount when the equal split exceeds the soft-cap share', () => {
    const spread = buildSpreadBlock({
      extraHoldingsCount: 2,
      newMoneyInr: 1_000_000,
      portfolioValueInr: 1_000_000,
      capPct: 7,
    });
    const uncapped = Math.floor(1_000_000 / 2);
    const capAmount = Math.floor(0.07 * (1_000_000 + 1_000_000));
    expect(uncapped).toBeGreaterThan(capAmount);
    expect(spread.capAmountInr).toBe(capAmount);
    expect(spread.perHoldingInr).toBe(capAmount);
    expect(spread.perHoldingWasCapped).toBe(true);
  });

  it('missing portfolio value leaves the soft-cap uncapped', () => {
    const spread = buildSpreadBlock({
      extraHoldingsCount: 10,
      newMoneyInr: 1_000_000,
      portfolioValueInr: null,
      capPct: 7,
    });
    expect(spread.capAmountInr).toBe(Number.POSITIVE_INFINITY);
    expect(spread.perHoldingInr).toBe(Math.floor(1_000_000 / 10));
    expect(spread.perHoldingWasCapped).toBe(false);

    const model = buildSummaryViewModel({});
    expect(model.spread.capAmountInr).toBe(Number.POSITIVE_INFINITY);
    expect(model.spread.perHoldingWasCapped).toBe(false);
  });
});
