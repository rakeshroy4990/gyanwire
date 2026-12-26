import { describe, expect, it } from 'vitest';
import { stockForecastView } from '../deepAnalysisStockForecast.js';

function planWith({ growth = 50, recentGrowth = 50, profitability = 50, safety = 50, overall = 50 } = {}) {
  return {
    symbol: 'HDFCBANK',
    overallRating: { score: overall },
    healthChecks: [
      { id: 'growth', score: growth, hasData: growth != null },
      { id: 'recentGrowth', score: recentGrowth, hasData: recentGrowth != null },
      { id: 'profitability', score: profitability, hasData: profitability != null },
      { id: 'safety', score: safety, hasData: safety != null },
    ],
  };
}

const brief = { symbol: 'HDFCBANK', median: '1100', target: '1120', low: '900' };

describe('stockForecastView', () => {
  it('leaves the analyst rise unchanged when the blend is 50', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.status).toBe('ready');
    expect(view.risePct).toBeCloseTo(10, 5);
    expect(view.riseLabel).toBe('+10.0%');
    expect(view.fallLabel).toBe('');
  });

  it('signs a below-price target with a minus and never shows −0.0%', () => {
    const down = stockForecastView({
      symbol: 'HDFCBANK', brief: { ...brief, median: '966' }, price: 1000, plan: planWith(),
    });
    expect(down.riseLabel).toBe('−3.4%');
    const flat = stockForecastView({
      symbol: 'HDFCBANK', brief: { ...brief, median: '999.7' }, price: 1000, plan: planWith(),
    });
    expect(flat.riseLabel).toBe('+0.0%');
  });

  it('nudges a strong blend up and stays within 4 points and 4% of the analyst anchor', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 99, recentGrowth: 99, profitability: 99, overall: 99 }),
      rsi: 52,
    });
    expect(view.risePct).toBeGreaterThan(10);
    expect(view.risePct - 10).toBeLessThanOrEqual(4);
    const forecastPrice = 1000 * (1 + view.risePct / 100);
    expect(forecastPrice).toBeLessThanOrEqual(1100 * 1.04);
    expect(forecastPrice).toBeGreaterThanOrEqual(1100 * 0.96);
  });

  it('nudges a weak blend down and stays within 4 points and 4% of the analyst anchor', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 10, recentGrowth: 10, profitability: 10, overall: 10 }),
      rsi: 52,
    });
    expect(view.risePct).toBeLessThan(10);
    expect(10 - view.risePct).toBeLessThanOrEqual(4);
    const forecastPrice = 1000 * (1 + view.risePct / 100);
    expect(forecastPrice).toBeGreaterThanOrEqual(1100 * 0.96);
  });

  it('uses the mean target when no median exists', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', target: '1100' },
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.risePct).toBeCloseTo(10, 5);
  });

  it('is unavailable when median and mean are missing', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', low: '900' },
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.status).toBe('unavailable');
    expect(view.message).toBe('A 1-year forecast is unavailable for HDFCBANK because analyst targets were not published.');
  });

  it('is unavailable when today’s price is missing', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: null,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.status).toBe('unavailable');
    expect(view.message).toBe('A 1-year forecast is unavailable for HDFCBANK because today’s share price is missing.');
  });

  it('shows a fall percent only when rsi14 is below 30', () => {
    const calm = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith(), rsi: 30,
    });
    const hotSell = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith({ safety: 50 }), rsi: 29,
    });
    expect(calm.fallLabel).toBe('');
    expect(hotSell.fallPct).toBeCloseTo(10, 5);
    expect(hotSell.fallLabel).toBe('If selling continues: −10.0%');
  });

  it('treats non-numeric buying heat as missing, not 0', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith(), rsi: 'N/A',
    });
    expect(view.fallPct).toBeNull();
    expect(view.fallLabel).toBe('');
  });

  it('matches hand-computed rise and fall caps', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 100, recentGrowth: 100, profitability: 100, overall: 100, safety: 0 }),
      rsi: 20,
    });
    expect(view.risePct).toBeCloseTo(14, 5);
    expect(view.fallPct).toBeCloseTo(13.6, 5);
  });

  it('keeps the rise and marks the fall unavailable when selling pressure is on and no low exists', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', median: '1100' },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.status).toBe('ready');
    expect(view.riseLabel).toBe('+10.0%');
    expect(view.fallLabel).toBe('');
    expect(view.fallNote).toBe('Selling pressure is on, but a fall forecast is unavailable because the analyst low target was not published.');
  });

  it('shows a 0.0% fall when the published low is already at or above today’s price', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', median: '1100', low: '1000' },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.fallPct).toBe(0);
    expect(view.fallLabel).toBe('If selling continues: −0.0%');
  });

  it('ignores a brief for another symbol', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'INFY', median: '1100', low: '900' },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.status).toBe('unavailable');
  });

  it('returns loading and error copy without inventing percentages', () => {
    expect(stockForecastView({ symbol: 'HDFCBANK', loading: true }).message)
      .toBe('Reading the 1-year forecast for HDFCBANK…');
    expect(stockForecastView({ symbol: 'HDFCBANK', error: 'Brief failed' }).message)
      .toBe('Brief failed');
  });
});
