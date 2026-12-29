import { describe, expect, it } from 'vitest';
import { analystTargetView, planSharePrice } from '../deepAnalysisAnalyst.js';

const published = {
  target: 966,
  low: 830,
  high: 1270,
  median: 950,
  consensus: 'Buy',
  analysts: 32,
  notes: [{ date: '2026-11-01' }],
};

const ADD_CEILING = 966 / 1.10;

describe('analystTargetView', () => {
  it('ranks Hold when the price is above the add range and at or under the mean', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 950,
    });
    expect(view.status).toBe('ready');
    expect(view.rank).toBe('Hold');
    expect(view.buying).toBe('₹830–₹878.18');
    expect(view.holding).toBe('₹878.18–₹966');
    expect(view.selling).toBe('Above ₹966');
    expect(ADD_CEILING).toBeCloseTo(878.1818, 3);
  });

  it('asks for a recheck when the price is below the published low', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 800,
    });
    expect(view.rank).toBe('Recheck');
    expect(view.buying).toBe('₹830–₹878.18');
  });

  it('keeps the published low when today’s price already sits inside the add range', () => {
    const view = analystTargetView({
      symbol: 'HDFCBANK',
      brief: { target: 973, median: 955, low: 830, high: 1270, analysts: 40, notes: [{ date: '2026-11-01' }] },
      price: 861.2,
    });
    expect(view.rank).toBe('Buying');
    expect(view.buying).toBe('₹830–₹884.55');
  });

  it('ranks Hold when the price sits inside the mean band', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 960,
    });
    expect(view.rank).toBe('Hold');
  });

  it('ranks Review when the price is above the mean', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 967,
    });
    expect(view.rank).toBe('Review');
  });

  it('ranks Review above the mean when the low leaves no add zone', () => {
    const view = analystTargetView({
      symbol: 'INFY',
      brief: { target: 1039, low: 980, high: 1200, analysts: 12, notes: [{ date: '2026-11-01' }] },
      price: 1040,
    });
    expect(view.rank).toBe('Review');
    expect(view.buying).toBe('');
    expect(view.holding).toBe('₹980–₹1,039');
    expect(view.selling).toBe('Above ₹1,039');
  });

  it('shows ranges and no rank when the price is missing', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: null,
    });
    expect(view.status).toBe('ready');
    expect(view.rank).toBeNull();
    expect(view.buying).toBe('₹830–₹878.18');
  });

  it('uses the stock plan current price only when the plan matches the selected symbol', () => {
    expect(planSharePrice({ symbol: 'RELIANCE', position: { currentPrice: 960 } }, 'reliance')).toBe(960);
    expect(planSharePrice({ symbol: 'RELIANCE', position: { currentPrice: 960 } }, 'INFY')).toBeNull();
    expect(planSharePrice(null, 'RELIANCE')).toBeNull();
  });

  it('shows ranges and no rank when the leftover plan price belongs to another symbol', () => {
    const view = analystTargetView({
      symbol: 'INFY',
      brief: published,
      price: planSharePrice({ symbol: 'RELIANCE', position: { currentPrice: 960 } }, 'INFY'),
    });
    expect(view.status).toBe('ready');
    expect(view.rank).toBeNull();
    expect(view.buying).toBe('₹830–₹878.18');
    expect(view.priceLabel).toBe('');
  });

  it('shows a high-only target and draws no bands', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: { high: 1270, notes: [{ date: '2026-11-01' }] },
      price: 950,
    });
    expect(view.status).toBe('ready');
    expect(view.figures).toEqual([
      expect.objectContaining({ label: 'High', value: '₹1,270' }),
    ]);
    expect(view.buying).toBe('');
    expect(view.holding).toBe('');
    expect(view.selling).toBe('');
    expect(view.rank).toBeNull();
  });

  it('shows the loading copy while the brief is reading', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      loading: true,
    });
    expect(view.status).toBe('loading');
    expect(view.message).toBe('Reading published analyst targets for RELIANCE…');
  });

  it('shows the brief error and does not invent ranges', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 950,
      error: 'Could not load published detail.',
    });
    expect(view.status).toBe('error');
    expect(view.message).toBe('Could not load published detail.');
    expect(view.buying).toBe('');
  });

  it('does not invent ranges when the brief is missing', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: null,
      price: 950,
    });
    expect(view.status).toBe('unavailable');
    expect(view.buying).toBe('');
    expect(view.holding).toBe('');
    expect(view.selling).toBe('');
    expect(view.rank).toBeNull();
  });

  it('does not use another stock brief under the selected symbol', () => {
    const view = analystTargetView({
      symbol: 'INFY',
      brief: { ...published, symbol: 'RELIANCE', notes: [{ date: '2026-11-01' }] },
      price: 1500,
    });
    expect(view.status).toBe('unavailable');
    expect(view.symbol).toBe('INFY');
    expect(view.buying).toBe('');
    expect(view.rank).toBeNull();
    expect(view.figures).toEqual([]);
  });

  it('does not treat the high target as a buy, hold, or sell boundary', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 1200,
    });
    expect(view.rank).toBe('Review');
    expect(view.buying).toBe('₹830–₹878.18');
    expect(view.holding).toBe('₹878.18–₹966');
    expect(view.selling).toBe('Above ₹966');
    expect(view.selling).not.toContain('1,270');
    expect(view.holding).not.toContain('1,270');
  });

  it('keeps rank Hold at the mean instead of Buying', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 966,
    });
    expect(view.rank).toBe('Hold');
    expect(view.selling).toBe('Above ₹966');
    expect(view.rank).not.toBe('Buying');
  });

  it('uses the mean, not the median, as the hold ceiling', () => {
    const view = analystTargetView({
      symbol: 'SBIN',
      brief: { target: 880, low: 730, high: 980, median: 879, analysts: 18, notes: [{ date: '2026-11-01' }] },
      price: 850,
    });
    expect(view.holding).toBe('₹800–₹880');
    expect(view.buying).toBe('₹730–₹800');
    expect(view.selling).toBe('Above ₹880');
    expect(view.rank).toBe('Hold');
  });

  it('starts review valuation at the mean even when mean and median nearly match', () => {
    const view = analystTargetView({
      symbol: 'CAMS',
      brief: { target: 879, low: 730, high: 1013, median: 880, analysts: 16, notes: [{ date: '2026-11-01' }] },
      price: 721,
    });
    expect(view.selling).toBe('Above ₹879');
    expect(view.rank).toBe('Recheck');
  });

  it('keeps the add ceiling at mean/1.10', () => {
    const cams = analystTargetView({
      symbol: 'CAMS',
      brief: { target: 879, low: 730, high: 1013, median: 880, analysts: 16, notes: [{ date: '2026-11-01' }] },
      price: 750,
    });
    expect(cams.buying).toBe('₹730–₹799.09');
    expect(cams.rank).toBe('Buying');

    const hdfc = analystTargetView({
      symbol: 'HDFCBANK',
      brief: { target: 973, low: 830, high: 1270, median: 955, analysts: 40, notes: [{ date: '2026-11-01' }] },
      price: 861.2,
    });
    expect(hdfc.buying).toBe('₹830–₹884.55');
    expect(hdfc.buying).not.toContain('955');
    expect(hdfc.rank).toBe('Buying');
  });

  it('draws no add range when the published low is already above mean/1.10', () => {
    const view = analystTargetView({
      symbol: 'HDFCBANK',
      brief: { target: 973, median: 955, low: 900, high: 1270, analysts: 40, notes: [{ date: '2026-11-01' }] },
      price: 900,
    });
    expect(view.buying).toBe('');
    expect(view.holding).toBe('₹900–₹973');
    expect(view.rank).toBe('Hold');
  });

  it('does not floor the add ceiling to the NSE tick', () => {
    const view = analystTargetView({
      symbol: 'HDFCBANK',
      brief: { target: 973, median: 877, low: 830, high: 1270, analysts: 40, notes: [{ date: '2026-11-01' }] },
      price: 850,
    });
    expect(view.buying).toBe('₹830–₹884.55');
    expect(view.rank).toBe('Buying');
  });

  it('asks for a recheck when LICI is below the published low', () => {
    const view = analystTargetView({
      symbol: 'LICI',
      brief: { target: 522, median: 510, low: 400, high: 690, analysts: 14, notes: [{ date: '2026-11-01' }] },
      price: 388,
    });
    expect(view.buying).toBe('₹400–₹474.55');
    expect(view.rank).toBe('Recheck');
    expect(view.selling).toMatch(/₹522/);
  });

  it('does not rank Buying when today’s price is above mean/1.10', () => {
    const view = analystTargetView({
      symbol: 'HAL',
      brief: { target: 5836, median: 5897, low: 3650, high: 6800, analysts: 22, notes: [{ date: '2026-11-01' }] },
      price: 5678,
    });
    expect(view.buying).toBe('₹3,650–₹5,305.45');
    expect(view.rank).toBe('Hold');
    expect(view.rank).not.toBe('Buying');
  });

  it('does not rank Buying above the add ceiling', () => {
    const view = analystTargetView({
      symbol: 'HDFCBANK',
      brief: { target: 973, median: 955, low: 830, high: 1270, analysts: 40, notes: [{ date: '2026-11-01' }] },
      price: 885,
    });
    expect(view.buying).toBe('₹830–₹884.55');
    expect(view.rank).toBe('Hold');
    expect(view.rank).not.toBe('Buying');
  });

  it('dates analyst targets from the newest note and marks them stale after 90 days', () => {
    const view = analystTargetView({
      symbol: 'LICI',
      brief: {
        target: 500,
        median: 490,
        low: 380,
        high: 560,
        analysts: 10,
        notes: [{ date: '2026-08-06' }],
      },
      price: 402,
      asOf: '2026-12-26',
    });
    expect(view.asOf).toBe('2026-08-06');
    expect(view.statusLabel).toMatch(/stale/i);
    expect(view.buying).toBe('');
    expect(view.holding).toBe('');
    expect(view.selling).toBe('');
    expect(view.figures.length).toBeGreaterThan(0);
  });

  it('shows targets from fewer than 3 analysts and draws no bands', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: { ...published, analysts: 2 },
      price: 950,
      asOf: '2026-12-26',
    });
    expect(view.status).toBe('ready');
    expect(view.figures.length).toBeGreaterThan(0);
    expect(view.buying).toBe('');
    expect(view.holding).toBe('');
    expect(view.selling).toBe('');
    expect(view.rank).toBeNull();
  });

  it('shows low, median, mean, and high as percent from today', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 1000,
      asOf: '2026-12-26',
    });
    expect(view.figures.map((row) => row.label)).toEqual(['Low', 'Median', 'Mean', 'High']);
    expect(view.figures.find((row) => row.label === 'Low').pctFromToday).toBeCloseTo(-17, 5);
    expect(view.figures.find((row) => row.label === 'Mean').pctLabel).toBe('−3.4%');
  });

  it('hides the Buying rank and buying range while the holding is over the size cap', () => {
    const view = analystTargetView({
      symbol: 'TESTCO',
      brief: { ...published, notes: [{ date: '2026-11-01' }] },
      price: 850,
      overCap: true,
      asOf: '2026-12-26',
    });
    expect(view.rank).not.toBe('Buying');
    expect(view.buying).toBe('');
    expect(view.asOf).toBe('2026-11-01');
  });

  it('distinguishes placeholder/zero targets from real but undated targets', () => {
    const view = analystTargetView({symbol:'TESTCO', brief:{target:'0', median:'N/A', low:'—', high:0}, price:100});
    expect(view.status).toBe('unavailable');
    expect(view.message).toMatch(/no usable analyst target data/i);
    expect(view.figures).toEqual([]);
  });

  it('does not show analyst targets that have no date', () => {
    const view = analystTargetView({
      symbol: 'CARTRADE',
      brief: { target: 900, median: 880, low: 700, high: 1000 },
      price: 800,
    });
    expect(view.status).toBe('unavailable');
    expect(view.figures).toEqual([]);
    expect(view.message).toMatch(/no date/i);
  });

  it('shows figures and draws no bands when the brief has no published low', () => {
    const view = analystTargetView({
      symbol: 'HDFCBANK',
      brief: { target: 973, median: 955, high: 1270, analysts: 40, notes: [{ date: '2026-11-01' }] },
      price: 900,
    });
    expect(view.status).toBe('ready');
    expect(view.buying).toBe('');
    expect(view.holding).toBe('');
    expect(view.rank).toBeNull();
    expect(view.figures.some((row) => row.label === 'Mean')).toBe(true);
  });
});
