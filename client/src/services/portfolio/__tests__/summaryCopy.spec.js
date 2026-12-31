import { describe, expect, it } from 'vitest';
import {
  buildHeadline,
  buildNextStepCards,
  buildSupport,
  formatINR,
  joinNames,
} from '../summaryCopy.js';

describe('joinNames', () => {
  it('formats 1, 2, and 3 names', () => {
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
  });
});

describe('buildHeadline', () => {
  it('returns good-shape when score >= goodThreshold', () => {
    expect(buildHeadline({ score: 80, goodThreshold: 75, overCapHoldings: [] }))
      .toBe('Portfolio structure scores well on available measures.');
  });

  it('returns top-heavy when over-cap holdings exist', () => {
    expect(buildHeadline({ score: 52, goodThreshold: 75, overCapHoldings: ['HDFCBANK'] }))
      .toBe("Your portfolio is concentrated; review position sizes.");
  });

  it('returns improvements otherwise', () => {
    expect(buildHeadline({ score: 52, goodThreshold: 75, overCapHoldings: [] }))
      .toBe('Your portfolio needs a few improvements.');
  });
});

describe('buildSupport', () => {
  it('handles 1 name', () => {
    expect(buildSupport({ overCapHoldings: ['HDFCBANK'], capPct: 7 }))
      .toBe('HDFCBANK is above your 7% cap. Review concentration before adding to it. Weight alone does not establish business quality.');
  });

  it('handles 2 names', () => {
    expect(buildSupport({ overCapHoldings: ['HDFCBANK', 'CAMS'], capPct: 7 }))
      .toBe('HDFCBANK and CAMS are above your 7% cap. Review concentration before adding to them. Weight alone does not establish business quality.');
  });

  it('handles 3 names', () => {
    expect(buildSupport({ overCapHoldings: ['A', 'B', 'C'], capPct: 7 }))
      .toBe('A, B and C are above your 7% cap. Review concentration before adding to them. Weight alone does not establish business quality.');
  });

  it('handles no over-cap', () => {
    expect(buildSupport({ overCapHoldings: [] }))
      .toBe('Review the available evidence before your next contribution.');
  });

  it('does not treat past profit as a strong business', () => {
    expect(buildSupport({
      overCapHoldings: ['HDFCBANK', 'CAMS'],
      capPct: 7,
      overCapAllStrong: true,
    })).toContain('Weight alone does not establish business quality.');
  });
});

describe('formatINR', () => {
  it('formats en-IN with rupee', () => {
    expect(formatINR(3977831)).toMatch(/₹/);
    expect(formatINR(3977831).replace(/\s/g, '')).toContain('39,77,831');
  });
});

describe('buildNextStepCards', () => {
  it('renders 3 cards when all conditions qualify', () => {
    const { heading, cards } = buildNextStepCards({
      overCapHoldings: ['A'],
      extraHoldingsCount: 14,
      newMoneyInr: 1000,
      coveragePct: 28.2,
    });
    expect(cards).toHaveLength(3);
    expect(heading).toBe('Your next 3 steps');
    expect(cards[0].tag).toBe('1 · PAUSE');
    expect(cards[1].tag).toBe('2 · SPREAD');
    expect(cards[2].tag).toBe('3 · UNLOCK');
  });

  it('renders 2 cards and renumbers', () => {
    const { heading, cards } = buildNextStepCards({
      overCapHoldings: [],
      extraHoldingsCount: 14,
      newMoneyInr: 1000,
      coveragePct: 28.2,
    });
    expect(cards).toHaveLength(2);
    expect(heading).toBe('Your next 2 steps');
    expect(cards[0].tag).toBe('1 · SPREAD');
    expect(cards[1].tag).toBe('2 · UNLOCK');
  });

  it('renders 1 card', () => {
    const { heading, cards } = buildNextStepCards({
      overCapHoldings: [],
      extraHoldingsCount: 0,
      coveragePct: 28.2,
    });
    expect(cards).toHaveLength(1);
    expect(heading).toBe('Your next step');
    expect(cards[0].tag).toBe('1 · UNLOCK');
  });

  it('renders ALL CLEAR when zero cards qualify', () => {
    const { heading, cards } = buildNextStepCards({
      overCapHoldings: [],
      extraHoldingsCount: 0,
      coveragePct: 90,
    });
    expect(cards).toHaveLength(1);
    expect(heading).toBe('Your next step');
    expect(cards[0].tag).toBe('ALL CLEAR');
    expect(cards[0].title).toBe('No concentration action identified');
  });
});

it('never presents hypothetical slots as recommended stocks', () => {
  const { cards } = buildNextStepCards({ extraHoldingsCount: 13, newMoneyInr: 500000, coveragePct: 95 });
  expect(cards[0].title).toBe('See the position-size scenario');
  expect(cards[0].body).toContain('does not identify stocks');
  expect(cards[0].body).not.toContain('Put new money into');
});
