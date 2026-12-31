import { describe, expect, it } from 'vitest';
import { stockForecastView as buildForecast, stockForecastHeadline } from '../deepAnalysisStockForecast.js';

const stockForecastView = inputs => buildForecast({ asOf: '2026-12-26', ...inputs });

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

const brief = { symbol: 'HDFCBANK', median: '1100', target: '1120', low: '900', analysts: 12, notes: [{ date: '2026-10-19' }] };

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

  it('does not adjust the analyst rise for growth or ranking', () => {
    const strong = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 99, recentGrowth: 99, profitability: 99, overall: 99 }),
      rsi: 52,
    });
    const weak = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 10, recentGrowth: 10, profitability: 10, overall: 10 }),
      rsi: 52,
    });
    expect(strong.risePct).toBeCloseTo(10, 5);
    expect(weak.risePct).toBeCloseTo(10, 5);
    expect(strong.note).not.toMatch(/adjusted/i);
  });

  it('uses the mean target when no median exists', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', target: '1100', analysts: 12, notes: [{ date: '2026-10-19' }] },
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.risePct).toBeCloseTo(10, 5);
    expect(view.method).toBe('mean');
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

  it('06-B a low RSI does not create a downside forecast', () => {
    const calm = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith(), rsi: 30,
    });
    const hotSell = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith({ safety: 50 }), rsi: 29,
    });
    expect(calm.fallLabel).toBe('');
    expect(hotSell.fallPct).toBeNull();
    expect(hotSell.fallLabel).toBe('');
  });

  it('treats non-numeric buying heat as missing, not 0', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK', brief, price: 1000, plan: planWith(), rsi: 'N/A',
    });
    expect(view.fallPct).toBeNull();
    expect(view.fallLabel).toBe('');
  });

  it('matches the analyst comparison without projecting downside', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief,
      price: 1000,
      plan: planWith({ growth: 100, recentGrowth: 100, profitability: 100, overall: 100, safety: 0 }),
      rsi: 20,
    });
    expect(view.risePct).toBeCloseTo(10, 5);
    expect(view.fallPct).toBeNull();
  });

  it('06-C shows a dated median without a downside forecast or published low', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', median: '1100', analysts: 12, notes: [{ date: '2026-10-19' }] },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.status).toBe('ready');
    expect(view.riseLabel).toBe('+10.0%');
    expect(view.fallLabel).toBe('');
    expect(view.fallNote).toBe('');
  });

  it('06-B a published low at the market price does not show negative zero', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', median: '1100', low: '1000', analysts: 12, notes: [{ date: '2026-10-19' }] },
      price: 1000,
      plan: planWith(),
      rsi: 20,
    });
    expect(view.fallPct).toBeNull();
    expect(view.fallLabel).toBe('');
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

  it('does not forecast from analyst targets that have no date', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { symbol: 'HDFCBANK', median: '1100', target: '1120', low: '900' },
      price: 1000,
      plan: planWith(),
      rsi: 52,
    });
    expect(view.status).toBe('unavailable');
    expect(view.risePct).toBeNull();
  });

  it('dates the forecast from the analyst target notes', () => {
    const view = stockForecastView({
      symbol: 'HDFCBANK',
      brief: { ...brief, notes: [{ date: '2026-10-19' }] },
      price: 1000,
      plan: planWith(),
      rsi: 52,
      asOf: '2026-12-26',
    });
    expect(view.status).toBe('ready');
    expect(view.asOf).toBe('2026-10-19');
    expect(view.dateBasis).toBe('relatedResearch');
    expect(stockForecastView({symbol:'HDFCBANK', brief:{...brief, asOf:'2026-11-01'}, price:1000}).dateBasis).toBe('consensus');
  });

  it('returns loading and error copy without inventing percentages', () => {
    expect(stockForecastView({ symbol: 'HDFCBANK', loading: true }).message)
      .toBe('Reading the 1-year forecast for HDFCBANK…');
    expect(stockForecastView({ symbol: 'HDFCBANK', error: 'Brief failed' }).message)
      .toBe('Brief failed');
  });
});


describe('single forecast headline', () => {
  const historical = {symbol:'HDFCBANK', trend:{pct:-12.5, currentPrice:1000, projectedPrice:875}};
  it('prioritizes eligible analyst targets without blending the trend', () => {
    const result = stockForecastHeadline({...stockForecastView({symbol:'HDFCBANK', brief:{...brief, asOf:'2026-11-01'}, price:1000}), historical});
    expect(result).toMatchObject({label:'+10.0%', basis:'Analyst consensus'});
  });
  it('makes an undated consensus fall back to a clearly conditional trend projection', () => {
    const result = stockForecastHeadline({...stockForecastView({symbol:'HDFCBANK', brief:{symbol:'HDFCBANK',median:'1500'}, price:1000}), historical});
    expect(result).toMatchObject({label:'−12.5%', basis:'Trend-only projection · low confidence'});
    expect(result.description).toContain('not an analyst target');
    expect(result.projectedPrice).toContain('875');
  });
  it('withholds a headline without valid matching history when analyst data is unavailable', () => {
    const unavailable = stockForecastView({symbol:'HDFCBANK',price:1000});
    expect(stockForecastHeadline(unavailable)).toBeNull();
    expect(stockForecastHeadline({...unavailable,historical:{...historical,symbol:'OTHER'}})).toBeNull();
    expect(stockForecastHeadline({...unavailable,historical:{...historical,trend:null}})).toBeNull();
  });
  it('rejects an extreme trend without changing a dated analyst comparison',()=>{
    const extreme={symbol:'HDFCBANK',trend:{pct:4214.8,currentPrice:100,projectedPrice:4314.8}};
    const unavailable=stockForecastView({symbol:'HDFCBANK',price:1000});
    expect(stockForecastHeadline({...unavailable,historical:extreme})).toBeNull();
    expect(stockForecastHeadline({...stockForecastView({symbol:'HDFCBANK',brief:{...brief,asOf:'2026-11-01'},price:1000}),historical:extreme}).label).toBe('+10.0%');
  });
  it('labels a dated research note as indicative, not verified consensus', () => {
    const result = stockForecastHeadline({...stockForecastView({symbol:'HDFCBANK',brief,price:1000}),historical});
    expect(result.basis).toBe('Indicative analyst comparison');
    expect(result.description).toContain('unconfirmed');
  });
});

describe('forecast provider audit', () => {
  it('never validates a foreign median with another provider range and count', () => {
    const view = stockForecastView({
      symbol:'THERMAX', price:2510, asOf:'2026-12-31',
      brief:{symbol:'THERMAX',target:'3548',low:'2650',high:'4965',median:'5000',
        targetSource:'Moneycontrol',medianSource:'Stock Analysis',analysts:20,asOf:'2026-12-07'}
    });
    expect(view).toMatchObject({status:'ready',method:'mean',riseLabel:'+41.4%',targetPrice:3548,
      targetSource:'Moneycontrol',separateMedian:5000, separateMedianSource:'Stock Analysis'});
  });
  it.each([
    ['CAMS',683.5,878.5,18,'2026-11-01','+28.5%'],
    ['LICI',388.5,522.26,23,'2026-08-12',null],
    ['IRCTC',653/1.52,653,9,'2026-11-19','+52.0%'],
    ['BEL',401.2,494.52,29,'2026-12-01','+23.3%'], // simulated valid date, not the provider's aggregate publication date
  ])('recomputes published target arithmetic and checks freshness for %s', (symbol,price,target,analysts,date,expected) => {
    const view = stockForecastView({symbol,price,asOf:'2026-12-31',
      brief:{symbol,target,analysts,asOf:date}});
    if (expected) expect(view.riseLabel).toBe(expected);
    else expect(view).toMatchObject({status:'unavailable',analystReason:'stale',risePct:null,targetPrice:target});
  });
  it('does not use just the foreign median when the primary target is missing', () => {
    const view=stockForecastView({symbol:'THERMAX',price:2510,brief:{
      symbol:'THERMAX',median:3426,analysts:20,asOf:'2026-12-07',
      targetSource:'Moneycontrol',medianSource:'Stock Analysis',
    }});
    expect(view).toMatchObject({status:'unavailable',analystReason:'missing_target',risePct:null,separateMedian:3426});
  });
  it('keeps a rejected target visible for audit without blending it into the trend', () => {
    const view=stockForecastView({symbol:'THERMAX',price:2510,
      brief:{symbol:'THERMAX',target:3548,analysts:20}});
    const headline=stockForecastHeadline({...view,historical:{symbol:'THERMAX',trend:{pct:-7.8,currentPrice:2510,projectedPrice:2314.22}}});
    expect(view).toMatchObject({status:'unavailable',analystReason:'undated',targetPrice:3548});
    expect(headline.label).toBe('−7.8%');
    expect(headline.description).toContain('publication date missing');
  });
});
