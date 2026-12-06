import { describe, expect, it } from 'vitest';
import { pickCandidates } from '../spread/pickCandidates.js';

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
