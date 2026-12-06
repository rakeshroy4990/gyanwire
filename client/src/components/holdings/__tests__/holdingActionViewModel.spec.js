import { describe, expect, it } from 'vitest';
import { toActionViewModel } from '../holdingActionViewModel.js';

const TODAY = '2026-12-06';

function hdfcFixture(overrides = {}) {
  return {
    ticker: 'HDFCBANK',
    price: 862.55,
    shares: 812,
    avg: 711.67,
    value: 700390.6,
    weight: 11.6,
    cap: 10.0,
    steps: [
      { n: 1, shares: 45, amount: 38815, when: 'now' },
      { n: 2, shares: 34, amount: 29327, when: '2026-12-20' },
      { n: 3, shares: 34, amount: 29327, when: '2027-01-03' },
    ],
    ratings: [
      { name: 'Buy', value: 83 },
      { name: 'Outperform', value: 13 },
      { name: 'Hold', value: 5 },
      { name: 'Underperform', value: 0 },
      { name: 'Sell', value: 0 },
    ],
    reviewOn: '2027-01-05',
    checks: {
      tax: 'missing',
      fair: 'missing',
      quality: 'missing',
      trend: 'missing',
    },
    ...overrides,
  };
}

describe('toActionViewModel', () => {
  it('1. builds the HDFCBANK trim headline', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.headline).toBe('Sell 113 shares over 4 weeks');
  });

  it('2. marks the first open step next and the rest later', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.steps.length).toBe(3);
    expect(vm.steps[0].state).toBe('next');
    expect(vm.steps[1].state).toBe('later');
    expect(vm.steps[2].state).toBe('later');
  });

  it('3. counts Buy + Outperform as positive analysts', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.analysts).toEqual({ positive: 96, total: 101 });
  });

  it('4. marks tax, fair, quality, and trend missing', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.checks.tax).toBe('missing');
    expect(vm.checks.fair).toBe('missing');
    expect(vm.checks.quality).toBe('missing');
    expect(vm.checks.trend).toBe('missing');
  });

  it('5. sets status to trim when overweight', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.status).toBe('trim');
  });

  it('6. sets status ok and clears steps when under the cap', () => {
    const vm = toActionViewModel(hdfcFixture({ ticker: 'LICI', weight: 5.1, cap: 10 }), TODAY);
    expect(vm.status).toBe('ok');
    expect(vm.steps.length).toBe(0);
    expect(vm.headline).toBe('LICI is inside your cap');
    expect(vm.subline).toBe('LICI is 5.1% of the book, under your 10% cap.');
  });

  it('7. returns null analysts when ratings are absent', () => {
    const vm = toActionViewModel(hdfcFixture({ ratings: null }), TODAY);
    expect(vm.analysts).toBeNull();
  });
});
