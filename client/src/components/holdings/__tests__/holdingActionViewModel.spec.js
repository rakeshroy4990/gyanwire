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
  it('1. waits on quality and the analyst target instead of a fixed share', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.headline).toBe('HDFCBANK is 11.6% of your book');
    expect(vm.subline).toBe('This size waits on the quality score and the analysts\' target.');
    expect(vm.status).toBe('ok');
    expect(vm.steps).toHaveLength(0);
    expect(vm.subline).not.toMatch(/cap|line is \d/i);
    expect(vm.position.gain).toBeCloseTo((862.55 - 711.67) * 812, 5);
  });

  it('2. keeps a strong name whose price is still under the analyst target', () => {
    const vm = toActionViewModel(hdfcFixture({
      name: 'HDFC Bank',
      weight: 11.3,
      price: 862.55,
      published: { median: 1100, target: 1193 },
    }), TODAY, {
      quality: { state: 'ready', verdict: 'pass', detail: { score: 82 } },
    });
    expect(vm.status).toBe('ok');
    expect(vm.tone).toBe('keep');
    expect(vm.steps).toHaveLength(0);
    expect(vm.headline).toBe('HDFC Bank is 11.3% of your book');
    expect(vm.subline).toBe('Quality passes (82/100). The analysts\' median target is ₹1,100, 27.5% above the price. Nothing to trim.');
  });

  it('3. counts Buy + Outperform as positive analysts', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.analysts).toEqual({ positive: 96, sell: 0, total: 101 });
    expect(vm.calls).toEqual([]);
  });

  it('3b. lists each named target, including a house that is selling', () => {
    const vm = toActionViewModel(hdfcFixture({
      published: {
        median: 1100,
        calls: [
          { name: 'Motilal Oswal', stance: 'Buy', target: '1300', date: '2026-10-24' },
          { name: 'Motilal Oswal', stance: 'Buy', target: '1500', date: '2025-01-01' },
          { name: 'ICICI Securities', stance: 'Sell', target: '940', date: '2026-07-24' },
          { name: 'Prabhudas Lilladher', stance: 'Hold', target: '1000', date: '2026-10-02' },
          { name: 'Undated Desk', stance: 'Buy', target: '1100' },
          { name: 'Undated Desk', stance: 'Sell', target: '700', date: '2026-03-01' },
          { name: 'Emkay', stance: '', target: '500', date: '2026-06-01' },
        ],
      },
    }), TODAY);
    expect(vm.calls).toEqual([
      { name: 'Motilal Oswal', stance: 'Buy', target: 1300, date: '24 Oct 2026' },
      { name: 'Prabhudas Lilladher', stance: 'Hold', target: 1000, date: '2 Oct 2026' },
      { name: 'ICICI Securities', stance: 'Sell', target: 940, date: '24 Jul 2026' },
      { name: 'Emkay', stance: '', target: 500, date: '1 Jun 2026' },
      { name: 'Undated Desk', stance: 'Sell', target: 700, date: '1 Mar 2026' },
    ]);
  });

  it('3c. keeps a later sell when an older higher target is listed first', () => {
    const vm = toActionViewModel(hdfcFixture({
      price: 1500,
      published: {
        median: 1100,
        calls: [
          { name: 'ICICI Securities', stance: 'Buy', target: '1400', date: '2026-01-01' },
          { name: 'ICICI Securities', stance: 'Sell', target: '800', date: '2026-07-24' },
          { name: 'Anand Rathi', stance: 'Buy', target: '2430', date: '2024-10-14' },
          { name: 'AnandRathi', stance: 'Sell', target: '1800', date: '2026-11-02' },
          { name: 'Motilal Oswal Private Wealth', stance: 'Buy', target: '2150', date: '2026-01-09' },
          { name: 'Nomura', stance: 'underperform', target: '870', date: '2026-09-01' },
        ],
      },
    }), TODAY);
    expect(vm.calls).toEqual([
      { name: 'AnandRathi', stance: 'Sell', target: 1800, date: '2 Nov 2026' },
      { name: 'Nomura', stance: 'Sell', target: 870, date: '1 Sep 2026' },
      { name: 'ICICI Securities', stance: 'Sell', target: 800, date: '24 Jul 2026' },
      { name: 'Motilal Oswal Private Wealth', stance: 'Buy', target: 2150, date: '9 Jan 2026' },
    ]);
    expect(vm.calls.some((call) => call.target < 1500 && call.stance === 'Sell')).toBe(true);
  });

  it('3d. drops a pre-split house target when the API cache is old', () => {
    const vm = toActionViewModel(hdfcFixture({
      published: {
        target: 973,
        median: 955,
        calls: [
          { name: 'ICICI Securities', stance: 'Buy', target: '920', date: '2026-10-18' },
          { name: 'Geojit Financial Services', stance: 'Buy', target: '2192', date: '2025-05-06' },
        ],
      },
    }), TODAY);
    expect(vm.calls).toEqual([
      { name: 'ICICI Securities', stance: 'Buy', target: 920, date: '18 Oct 2026' },
    ]);
    expect(vm.subline).not.toMatch(/2,?192/);
  });

  it('4. marks tax missing when unestimated', () => {
    const vm = toActionViewModel(hdfcFixture(), TODAY);
    expect(vm.tax).toBe('missing');
    expect(vm.assessments.valuation).toBeNull();
    expect(vm.assessments.quality).toBeNull();
    expect(vm.assessments.trend).toBeNull();
  });

  it('4b. looks again when quality fails or the price is above the analyst target', () => {
    const failed = toActionViewModel(hdfcFixture({
      name: 'HDFC Bank',
      published: { median: 1100 },
    }), TODAY, {
      quality: { state: 'ready', verdict: 'fail', detail: { score: 41 } },
    });
    expect(failed.status).toBe('review');
    expect(failed.steps).toHaveLength(0);
    expect(failed.subline).toBe('Quality fails (41/100). The analysts\' median target is ₹1,100, 27.5% above the price.');

    const rich = toActionViewModel(hdfcFixture({
      name: 'HDFC Bank',
      price: 1200,
      published: { median: 1100 },
    }), TODAY, {
      quality: { state: 'ready', verdict: 'pass', detail: { score: 82 } },
    });
    expect(rich.status).toBe('review');
    expect(rich.subline).toBe('Quality passes (82/100). The price is above the analysts\' median target of ₹1,100.');
  });

  it('5. does not trim just because the weight is high', () => {
    const vm = toActionViewModel(hdfcFixture({ weight: 18 }), TODAY);
    expect(vm.status).toBe('ok');
    expect(vm.steps).toHaveLength(0);
    expect(vm.subline).toMatch(/quality score and the analysts' target/);
  });

  it('6. sets status ok and clears steps when under the cap', () => {
    const vm = toActionViewModel(hdfcFixture({ ticker: 'LICI', weight: 5.1, cap: 10 }), TODAY);
    expect(vm.status).toBe('ok');
    expect(vm.steps.length).toBe(0);
    expect(vm.headline).toBe('LICI is 5.1% of your book');
    expect(vm.subline).toBe('This size waits on the quality score and the analysts\' target.');
  });

  it('7. returns null analysts when ratings are absent', () => {
    const vm = toActionViewModel(hdfcFixture({ ratings: null }), TODAY);
    expect(vm.analysts).toBeNull();
  });

  it('8. looks again when quality is on watch', () => {
    const vm = toActionViewModel(hdfcFixture({
      published: { median: 1100 },
    }), TODAY, {
      quality: { state: 'ready', verdict: 'watch', detail: { score: 64 } },
    });
    expect(vm.status).toBe('review');
    expect(vm.steps).toHaveLength(0);
    expect(vm.subline).toBe('Quality is on watch (64/100). The analysts\' median target is ₹1,100, 27.5% above the price.');
  });

  it('9. says it is checking while quality is still loading', () => {
    const vm = toActionViewModel(hdfcFixture({
      published: { median: 1100 },
    }), TODAY, {
      quality: { state: 'loading' },
    });
    expect(vm.status).toBe('ok');
    expect(vm.subline).toBe('Checking the quality score. The analysts\' median target is ₹1,100, 27.5% above the price.');
  });

  it('10. looks again while quality is loading if the price is already above the target', () => {
    const vm = toActionViewModel(hdfcFixture({
      price: 1200,
      published: { median: 1000 },
    }), TODAY, {
      quality: { state: 'loading' },
    });
    expect(vm.status).toBe('review');
    expect(vm.subline).toBe('Checking the quality score. The price is above the analysts\' median target of ₹1,000.');
  });

  it('12. uses the mean target when the median is missing', () => {
    const vm = toActionViewModel(hdfcFixture({
      name: 'HDFC Bank',
      weight: 11.3,
      price: 900,
      published: { target: '1000', median: '' },
    }), TODAY, {
      quality: { state: 'ready', verdict: 'pass', detail: { score: 80 } },
    });
    expect(vm.subline).toBe('Quality passes (80/100). The analysts\' mean target is ₹1,000, 11.1% above the price. Nothing to trim.');
  });

  it('13. does not turn a 12% weight into a sell', () => {
    const vm = toActionViewModel(hdfcFixture({
      name: 'HDFC Bank',
      weight: 0.1204,
      price: 100,
      published: { median: 120 },
    }), TODAY, {
      quality: { state: 'ready', verdict: 'pass', detail: { score: 80 } },
    });
    expect(vm.status).toBe('ok');
    expect(vm.steps).toHaveLength(0);
    expect(vm.subline).toMatch(/Nothing to trim/);
    expect(vm.subline).not.toMatch(/12%/);
  });

  it('14. does not draw a trim under the line as a move up to that line', () => {
    const vm = toActionViewModel(hdfcFixture({
      name: 'HDFC Bank',
      weight: 0.113,
      cap: 0.12,
      heavyweight: true,
      benchWeight: 6.31 / 100,
      benchLabel: 'Nifty 500',
      call: 'TRIM',
      steps: [
        { n: 1, action: 'SELL', qty: 5 },
        { n: 2, action: 'SELL', qty: 4 },
        { n: 3, action: 'SELL', qty: 4 },
      ],
    }), TODAY);
    expect(vm.subline).not.toMatch(/above that line/);
    expect(vm.weightAfter).toBe(vm.weightNow);
    expect(vm.weightNow).toBeLessThan(vm.weightCap);
  });

  it('11. buys at lower prices, one target at a time', () => {
    const vm = toActionViewModel(hdfcFixture({
      call: 'ADD',
      weight: 5,
      cap: 10,
      published: { median: 1100 },
      steps: [
        { n: 1, action: 'BUY', shares: 20 },
        { n: 2, action: 'BUY', shares: 15 },
        { n: 3, action: 'BUY', shares: 15 },
      ],
    }), TODAY, {
      quality: { state: 'ready', verdict: 'pass', detail: { score: 82 } },
    });
    expect(vm.status).toBe('add');
    expect(vm.plan).toBe('buy');
    expect(vm.steps).toHaveLength(3);
    expect(vm.steps.every((step) => step.target < vm.position.price)).toBe(true);
    expect(vm.steps[1].target).toBeLessThan(vm.steps[0].target);
    expect(vm.steps[2].target).toBeLessThan(vm.steps[1].target);
    expect(vm.subline).toMatch(/3 prices/);
  });
});
