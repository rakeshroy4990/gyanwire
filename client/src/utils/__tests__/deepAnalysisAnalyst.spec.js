import { describe, expect, it } from 'vitest';
import { analystTargetView, planSharePrice } from '../deepAnalysisAnalyst.js';

const published = {
  target: 966,
  low: 830,
  high: 1270,
  median: 950,
  consensus: 'Buy',
  analysts: 32,
};

describe('analystTargetView', () => {
  it('ranks Buying when the price is at the lower of the mean and the median', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 950,
    });
    expect(view.status).toBe('ready');
    expect(view.rank).toBe('Buying');
    expect(view.buying).toBe('₹830–₹950');
    expect(view.holding).toBe('₹950–₹966');
    expect(view.selling).toBe('₹966 and above');
  });

  it('ranks Buying when the price is below the published low', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 800,
    });
    expect(view.rank).toBe('Buying');
  });

  it('ranks Hold when the price sits inside the mean-median band', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 960,
    });
    expect(view.rank).toBe('Hold');
  });

  it('ranks Selling when the price is above the higher of the mean and the median', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 967,
    });
    expect(view.rank).toBe('Selling');
  });

  it('ranks Selling above the mean when no hold band exists', () => {
    const view = analystTargetView({
      symbol: 'INFY',
      brief: { target: 1039, low: 812, high: 1200 },
      price: 1040,
    });
    expect(view.rank).toBe('Selling');
    expect(view.holding).toBe('');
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
    expect(view.buying).toBe('₹830–₹950');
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
    expect(view.buying).toBe('₹830–₹950');
    expect(view.priceLabel).toBe('');
  });

  it('marks targets unavailable when no mean, low, or median was published', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: { high: 1270 },
      price: 950,
    });
    expect(view.status).toBe('unavailable');
    expect(view.message).toBe('Analyst targets were not published for RELIANCE.');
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
      brief: { ...published, symbol: 'RELIANCE' },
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
    expect(view.rank).toBe('Selling');
    expect(view.buying).toBe('₹830–₹950');
    expect(view.holding).toBe('₹950–₹966');
    expect(view.selling).toBe('₹966 and above');
    expect(view.selling).not.toContain('1,270');
    expect(view.holding).not.toContain('1,270');
  });

  it('keeps rank Hold at the upper boundary instead of Buying', () => {
    const view = analystTargetView({
      symbol: 'RELIANCE',
      brief: published,
      price: 966,
    });
    expect(view.rank).toBe('Hold');
    expect(view.selling).toBe('₹966 and above');
    expect(view.rank).not.toBe('Buying');
  });

  it('does not show a one-rupee hold band when mean and median nearly match', () => {
    const view = analystTargetView({
      symbol: 'SBIN',
      brief: { target: 880, low: 730, high: 980, median: 879 },
      price: 850,
    });
    expect(view.holding).toBe('');
    expect(view.buying).toBe('₹730–₹880');
    expect(view.selling).toBe('Above ₹880');
    expect(view.rank).toBe('Buying');
  });

  it('starts the selling range at the higher of mean and median when those targets nearly match', () => {
    const view = analystTargetView({
      symbol: 'CAMS',
      brief: { target: 879, low: 730, high: 1013, median: 880 },
      price: 721,
    });
    expect(view.holding).toBe('');
    expect(view.buying).toBe('₹730–₹880');
    expect(view.selling).toBe('Above ₹880');
    expect(view.selling).not.toContain('879');
  });
});
