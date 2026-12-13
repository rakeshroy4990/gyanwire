import { describe, expect, it } from 'vitest';
import { pickCandidates, universeListFromRepo } from '../spread/pickCandidates.js';
import { mappedSectorWeightsFrom } from '../summaryViewModel.js';

const universe = [
  { symbol: 'A1', name: 'A1 Co', sector: 'Alpha', marketCapBucket: 'large', _index: 0 },
  { symbol: 'A2', name: 'A2 Co', sector: 'Alpha', marketCapBucket: 'mid', _index: 1 },
  { symbol: 'B1', name: 'B1 Co', sector: 'Beta', marketCapBucket: 'large', _index: 2 },
  { symbol: 'C1', name: 'C1 Co', sector: 'Gamma', marketCapBucket: 'large', _index: 3 },
  { symbol: 'HELD', name: 'Held Co', sector: 'Delta', marketCapBucket: 'large', _index: 4 },
  { symbol: 'OVER', name: 'Over Co', sector: 'Epsilon', marketCapBucket: 'large', _index: 5 },
];

describe('pickCandidates', () => {
  it('never returns held or over-cap symbols', () => {
    const out = pickCandidates({
      universe,
      heldSymbols: ['held'],
      overCapSymbols: ['over'],
      mappedSectorWeights: {},
      count: 10,
    });
    const symbols = out.map((row) => row.symbol);
    expect(symbols).not.toContain('HELD');
    expect(symbols).not.toContain('OVER');
  });

  it('output length is min(count, pool size)', () => {
    const out = pickCandidates({
      universe,
      heldSymbols: ['HELD'],
      overCapSymbols: ['OVER'],
      mappedSectorWeights: {},
      count: 100,
    });
    expect(out).toHaveLength(4);
    expect(pickCandidates({
      universe,
      heldSymbols: [],
      overCapSymbols: [],
      mappedSectorWeights: {},
      count: 2,
    })).toHaveLength(2);
  });

  it('first round has all distinct sectors', () => {
    const out = pickCandidates({
      universe,
      heldSymbols: ['HELD'],
      overCapSymbols: ['OVER'],
      mappedSectorWeights: { Alpha: 10, Beta: 5, Gamma: 0 },
      count: 3,
    });
    const sectors = out.map((row) => row.sector);
    expect(new Set(sectors).size).toBe(3);
  });

  it('picks a sector with weight 0 before a sector with weight 10', () => {
    const out = pickCandidates({
      universe: [
        { symbol: 'HEAVY', name: 'Heavy', sector: 'Heavy', marketCapBucket: 'large', _index: 0 },
        { symbol: 'EMPTY', name: 'Empty', sector: 'Empty', marketCapBucket: 'large', _index: 1 },
      ],
      heldSymbols: [],
      overCapSymbols: [],
      mappedSectorWeights: { Heavy: 10, Empty: 0 },
      count: 1,
    });
    expect(out[0].symbol).toBe('EMPTY');
    expect(out[0].reason).toBe('You hold nothing in Empty yet');
    expect(out[0].why).toBe(
      'You hold nothing in Empty yet. EMPTY is the largest name in Empty that you do not already own. Add it with new money so the book depends on more than the names you already hold.',
    );
  });

  it('counts a construction company from its name and a cement ticker from its ending', () => {
    expect(mappedSectorWeightsFrom([
      { symbol: 'AFCONS', name: 'Afcons Infrastructure Limited', value: 100 },
    ]).Construction).toBeGreaterThan(0);
    expect(mappedSectorWeightsFrom([
      { symbol: 'HGINFRA', value: 100 },
    ]).Construction).toBeGreaterThan(0);
    expect(mappedSectorWeightsFrom([
      { symbol: 'SHREDIGCEM', value: 100 },
    ])['Construction Materials']).toBeGreaterThan(0);
    expect(mappedSectorWeightsFrom([
      { symbol: 'JKCEMENT', name: 'JK Cement', value: 100 },
    ])['Construction Materials']).toBeGreaterThan(0);
  });

  it('does not offer LT when a construction holding is already in the book', () => {
    const rows = [
      { symbol: 'AFCONS', name: 'Afcons Infrastructure Limited', value: 200 },
      { symbol: 'HDFCBANK', value: 800 },
    ];
    const weights = mappedSectorWeightsFrom(rows);
    expect(weights.Construction).toBeGreaterThan(0);
    const out = pickCandidates({
      universe: universeListFromRepo(),
      heldSymbols: ['AFCONS', 'HDFCBANK'],
      mappedSectorWeights: weights,
      count: 8,
    });
    expect(out.map((row) => row.symbol)).not.toContain('LT');
    expect(out.every((row) => row.sector !== 'Construction')).toBe(true);
  });

  it('does not offer UltraTech when any cement ticker is already held', () => {
    const rows = [
      { symbol: 'SHREDIGCEM', value: 150 },
      { symbol: 'INFY', value: 850 },
    ];
    const weights = mappedSectorWeightsFrom(rows);
    expect(weights['Construction Materials']).toBeGreaterThan(0);
    const out = pickCandidates({
      universe: universeListFromRepo(),
      heldSymbols: ['SHREDIGCEM', 'INFY'],
      mappedSectorWeights: weights,
      count: 8,
    });
    expect(out.map((row) => row.symbol)).not.toContain('ULTRACEMCO');
    expect(out.every((row) => row.sector !== 'Construction Materials')).toBe(true);
  });

  it('says to add the name with new money instead of an over-cap holding', () => {
    const out = pickCandidates({
      universe: [
        { symbol: 'SUNPHARMA', name: 'Sun Pharma', sector: 'Healthcare', marketCapBucket: 'large', _index: 0 },
      ],
      heldSymbols: [],
      overCapSymbols: ['HDFCBANK', 'INFY'],
      mappedSectorWeights: { Healthcare: 1.2 },
      count: 1,
    });
    expect(out[0].why).toBe(
      'Only 1.2% of your mapped equity is in Healthcare. SUNPHARMA is the largest name in Healthcare that you do not already own. Add it with new money instead of putting more into HDFCBANK and INFY.',
    );
  });

  it('same input twice gives identical output', () => {
    const args = {
      universe,
      heldSymbols: ['HELD'],
      overCapSymbols: ['OVER'],
      mappedSectorWeights: { Alpha: 12.3, Beta: 0 },
      count: 4,
    };
    expect(pickCandidates(args)).toEqual(pickCandidates(args));
  });
});
