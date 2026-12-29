import { describe, expect, it } from 'vitest';
import { historicalOutlook } from '../deepAnalysisHistoricalOutlook.js';

const symbol = 'EXAMPLE';
const end = Date.parse('2026-12-28T00:00:00Z');
const rows = Array.from({length: 366}, (_, i) => {
  const day = new Date(end - i * 86400000);
  return { trade_date: day.toISOString().slice(0, 10), split_adj_close: 100 + i * .05 + (i % 2), raw_close: 10000 };
}).filter(row => ![0, 6].includes(new Date(row.trade_date).getUTCDay()));
const fixture = (overrides = {}) => ({
  found: true, symbol, exchange: 'NSE', isin: 'TESTISIN', listingId: 123,
  source: 'YAHOO_LIVE', provenance: {origin: 'VERIFIED_MARKET', provider: 'Yahoo Finance (EXAMPLE.NS)'},
  marketSession: {asOf: '2026-12-28T13:00:00Z', latestCompletedSession: '2026-12-28'},
  currentQuote: {status:'ok', price:200, currency:'INR', exchange:'NSE', session:'2026-12-28', tradedAt:'2026-12-28T10:00:00Z', retrievedAt:'2026-12-28T13:00:00Z', source:'Yahoo Finance'},
  recentSeries: rows, ...overrides,
});
const view = (overrides = {}, selected = {}) => historicalOutlook({stock:fixture(overrides), symbol, exchange:'NSE', isin:'TESTISIN', listingId:123, ...selected});

describe('historical outlook', () => {
  it('uses past-year split-adjusted prices and an independent web quote', () => {
    const result = view();
    expect(result.end).toBe('2026-12-28');
    expect(result.observations).toBeGreaterThanOrEqual(200);
    expect(result.priceReturn).toMatch(/^−/);
    expect(result.closeRange).not.toContain('10,000');
    expect(result.scenario.current).toBe('₹200.00');
    expect(result.scenario.lowerChange).toMatch(/^−/);
    expect(result.scenario.upperChange).toMatch(/^\+/);
    expect(result.methodology).toContain('not predicted prices');
  });

  it('calculates volatility from the sample rather than using an analyst target or arbitrary percent', () => {
    const sorted = [...rows].reverse();
    const logs = sorted.slice(1).map((r,i) => Math.log(r.split_adj_close / sorted[i].split_adj_close));
    const mean = logs.reduce((s,v) => s+v,0)/logs.length;
    const sigma = Math.sqrt(logs.reduce((s,v)=>s+(v-mean)**2,0)/(logs.length-1)*252);
    expect(view().annualizedVolatility).toBe((sigma*100).toFixed(1)+'%');
  });

  it('projects a known log-linear trend from all daily observations, using the web quote as the price anchor', () => {
    const exponential = rows.map(row => ({
      ...row,
      split_adj_close: 100 * Math.exp(Math.log(1.2) * (Date.parse(row.trade_date) - end) / (365 * 86400000)),
    }));
    const result = view({recentSeries: exponential});
    expect(result.trend.pct).toBeCloseTo(20, 8);
    expect(result.trend.projectedPrice).toBeCloseTo(240, 8);
    expect(result.trend.currentPrice).toBe(200);
    expect(view({currentQuote:null}).trend).toBeNull();
  });

  it.each([43.148,.3])('withholds extreme %s× extrapolation but retains actual historical performance',factor=>{
    const exponential=rows.map(row=>({...row,split_adj_close:100*Math.exp(Math.log(factor)*(Date.parse(row.trade_date)-end)/(365*86400000))}));
    const result=view({recentSeries:exponential});
    expect(result.trend).toBeNull();
    expect(result.trendSuppressed).toBe(true);
    expect(result.priceReturn).toBeTruthy();
    expect(result.observations).toBeGreaterThanOrEqual(200);
  });
  it('does not use the history close as the current price when the web quote is absent or stale', () => {
    expect(view({currentQuote:null}).scenario).toBeNull();
    expect(view({currentQuote:{...fixture().currentQuote,session:'2026-12-23'}}).scenario).toBeNull();
    expect(view({currentQuote:{...fixture().currentQuote,exchange:'BSE'}}).scenario).toBeNull();
  });

  it('rejects mismatched listings and unverified or raw-only history', () => {
    expect(view({}, {symbol:'OTHER'})).toBeNull();
    expect(view({}, {exchange:'BSE'})).toBeNull();
    expect(view({}, {listingId:456})).toBeNull();
    expect(view({}, {isin:'WRONG'})).toBeNull();
    expect(view({provenance:{origin:'UNKNOWN'}})).toBeNull();
    expect(view({source:'DUCKDB_LAKE'})).toBeNull();
    expect(view({coverage:{basis:'RAW', missingArchives:0}})).toBeNull();
    expect(view({status:'DELISTED'})).toBeNull();
  });

  it('rejects short, stale, discontinuous, raw-only and contradictory price histories', () => {
    expect(view({recentSeries:rows.slice(0,30)})).toBeNull();
    expect(view({recentSeries:rows.slice(15)})).toBeNull();
    expect(view({recentSeries:rows.filter((_,i)=>i<100||i>115)})).toBeNull();
    expect(view({recentSeries:rows.map(({split_adj_close,...r})=>r)})).toBeNull();
    expect(view({recentSeries:[...rows,{...rows[0],split_adj_close:999}]})).toBeNull();
  });

  it('ignores the current incomplete trading session', () => {
    const result = view({marketSession:{asOf:'2026-12-28T06:00:00Z',latestCompletedSession:'2026-12-25'}});
    expect(result.end).toBe('2026-12-25');
  });
});
