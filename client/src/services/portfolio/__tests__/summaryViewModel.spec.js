import { describe, expect, it } from 'vitest';
import { buildSummaryViewModel } from '../summaryViewModel.js';

describe('buildSummaryViewModel', () => {
  it('maps normal portfolio insights data', () => {
    const model = buildSummaryViewModel({
      score: {
        total: 52,
        pillars: [
          { key: 'diversification', label: 'Diversification', score: 50 },
          { key: 'concentration', label: 'Concentration and position hygiene', score: 74 },
        ],
        confidence: { level: 'Low', reason: 'Sector data covers 28.2% of equity' },
      },
      verdict: { chips: ['Growth', 'High risk', 'Health 52'] },
      visuals: { sectorCoverage: 0.282 },
      rows: [
        { symbol: 'HDFCBANK', weight: 0.12, value: 120000, returnPct: 0.15, inScore: true },
        { symbol: 'CAMS', weight: 0.09, value: 90000, returnPct: 0.2, inScore: true },
        { symbol: 'SMALL', weight: 0.02, value: 20000, returnPct: -0.3, inScore: true },
      ],
      holdingsValue: 1000000,
      capPct: 7,
    });

    expect(model.score).toBe(52);
    expect(model.goodThreshold).toBe(75);
    expect(model.pointsToGood).toBe(23);
    expect(model.riskLabel).toBe('High risk');
    expect(model.confidence).toBe('low');
    expect(model.coveragePct).toBe(28.2);
    expect(model.subScores).toEqual([
      { key: 'diversification', label: 'Diversification', value: 50 },
      { key: 'concentration', label: 'Concentration & hygiene', value: 74 },
    ]);
    expect(model.overCapHoldings).toEqual(['HDFCBANK', 'CAMS']);
    expect(model.capPct).toBe(7);
    expect(model.deepLosersCount).toBe(1);
    expect(model.newMoneyInr).toBeGreaterThan(0);
    expect(model.extraHoldingsCount).toBeGreaterThan(0);
    expect(model.overCapAllStrong).toBe(false); // positive returns do not establish company quality
  });

  it('returns safe defaults when fields are missing', () => {
    const model = buildSummaryViewModel({});
    expect(model).toEqual({
      score: 0,
      goodThreshold: 75,
      riskLabel: 'Moderate risk',
      confidence: 'low',
      coveragePct: 0,
      subScores: [
        { key: 'diversification', label: 'Diversification', value: 0 },
        { key: 'concentration', label: 'Concentration & hygiene', value: 0 },
      ],
      overCapHoldings: [],
      capPct: 7,
      newMoneyInr: 0,
      extraHoldingsCount: 0,
      deepLosersCount: 0,
      pointsToGood: 75,
      overCapAllStrong: false,
      spread: {
        extraHoldingsCount: 0,
        newMoneyInr: 0,
        perHoldingInr: 0,
        capAmountInr: Number.POSITIVE_INFINITY,
        perHoldingWasCapped: false,
        heldSymbols: [],
        mappedSectorWeights: {},
        coveragePct: 0,
      },
    });
    expect(() => buildSummaryViewModel(null)).not.toThrow();
    expect(() => buildSummaryViewModel(undefined)).not.toThrow();
  });

  it('sets pointsToGood to 0 when score >= goodThreshold', () => {
    const model = buildSummaryViewModel({
      score: { total: 80, pillars: [], confidence: { level: 'High' } },
      goodThreshold: 75,
    });
    expect(model.score).toBe(80);
    expect(model.pointsToGood).toBe(0);
    expect(model.confidence).toBe('high');
  });
});
