import { describe, expect, it } from 'vitest';
import { peerSwitchDecision, peerSwitchScenario } from '../deepAnalysisPeerSwitch.js';

const valuation = (value, observation = '2026-12-27') => ({ label: 'P/B', value, observation });
function ranked(gaps = [3, 3, 1], multiples = [2.1, 2.2, 2.3]) {
  return {
    score: 79, sharedPanelSize: 6,
    comparisonRows: [
      { current: true, currentScore: 79, valuation: valuation(2.5) },
      ...gaps.map((gap, i) => ({
        symbol: ['ICICIBANK', 'KOTAKBANK', 'AXISBANK'][i], gap, peerScore: 79 + gap,
        valuation: multiples[i] == null ? null : valuation(multiples[i]),
      })),
    ],
  };
}

describe('peer switch screening', () => {
  it('does not rotate a 79-point company because three peers lead by only 1–3 points', () => {
    expect(peerSwitchDecision(ranked())).toMatchObject({ action: 'No peer-driven switch', switchPct: 0, gap: 3 });
  });
  it('keeps the current stock when peers do not score higher', () => {
    expect(peerSwitchDecision(ranked([0, -1, -2]))).toMatchObject({ action: 'Keep current stock', switchPct: 0 });
  });
  it('does not suggest a switch when the comparative panel is thin', () => {
    expect(peerSwitchDecision({ ...ranked([15, 12, 10]), sharedPanelSize: 2 })).toMatchObject({ action: 'Insufficient evidence', switchPct: 0 });
  });
  it('requires dated comparable valuation, not just a material quality gap', () => {
    const missing = ranked([15, 12, 10], [null, null, null]);
    expect(peerSwitchDecision(missing)).toMatchObject({ action: 'Review valuation before switching', switchPct: 0 });
    const stale = ranked([15, 12, 10]);
    stale.comparisonRows.slice(1).forEach(row => { row.valuation.observation = '2026-12-26'; });
    expect(peerSwitchDecision(stale).switchPct).toBe(0);
  });
  it('rejects more expensive peers and reviews a materially better reasonably priced alternative', () => {
    expect(peerSwitchDecision(ranked([15, 12, 10], [3, 3.1, 3.2])).switchPct).toBe(0);
    expect(peerSwitchDecision(ranked([15, 12, 10], [3, 2.2, 2.3]))).toMatchObject({
      action: 'Consider a partial switch', candidateSymbol: 'KOTAKBANK', switchPct: 20, gap: 15, candidateGap: 12,
    });
  });
  it('limits the illustrative switch to sellable shares and estimates the cost-recovery hurdle', () => {
    const decision = peerSwitchDecision(ranked([15, 12, 10]));
    const scenario = peerSwitchScenario(decision, {
      quantity: 100, sellableQty: 15, price: 1000, asOf: '2026-12-27',
      lots: [{ quantity: 100, acquiredOn: '2026-05-01', price: 800 }],
    });
    expect(scenario).toMatchObject({ shares: 15, gross: 15000, charges: 75, tax: 624, net: 14301 });
    expect(scenario.hurdlePct).toBeCloseTo(4.888, 2);
  });
  it('does not fabricate net proceeds when tax lots are unknown or price/quantity is blocked', () => {
    const decision = peerSwitchDecision(ranked([15, 12, 10]));
    expect(peerSwitchScenario(decision, { quantity: 100, sellableQty: 20, price: 1000, asOf: '2026-12-27' })).toMatchObject({
      shares: 20, gross: 20000, tax: null, net: null, hurdlePct: null,
    });
    expect(peerSwitchScenario(decision, { quantity: 100, sellableQty: null, price: 1000 })).toBeNull();
    expect(peerSwitchScenario(decision, { quantity: 100, sellableQty: 20, price: 1000, blocked: true })).toBeNull();
  });
});
