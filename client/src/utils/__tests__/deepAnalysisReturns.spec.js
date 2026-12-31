import { describe, expect, it } from 'vitest';
import {
  annualizedReturnPct,
  benchmarkComparison,
  requestedWindowReturn,
  sharpeLabel,
  windowCoversYears,
} from '../deepAnalysisReturns.js';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';

function prices({ first, last, start, end, days }) {
  return {
    firstAdjClose: first,
    lastAdjClose: last,
    startDate: start,
    endDate: end,
    tradingDays: days,
  };
}

describe('N-year return from adjusted prices', () => {
  it('uses only the requested N-year window, not a longer history', () => {
    const tenYear = annualizedReturnPct(prices({
      first: 100,
      last: 250,
      start: '2016-12-26',
      end: '2026-12-24',
      days: 2471,
    }));
    const fiveYear = annualizedReturnPct(prices({
      first: 180,
      last: 250,
      start: '2021-12-25',
      end: '2026-12-24',
      days: 1235,
    }));
    expect(tenYear).not.toBeNull();
    expect(fiveYear).not.toBeNull();
    expect(fiveYear).not.toBeCloseTo(tenYear, 1);

    const requestedFive = requestedWindowReturn({
      yearsRequested: 5,
      ...prices({
        first: 180,
        last: 250,
        start: '2021-12-25',
        end: '2026-12-24',
        days: 1235,
      }),
      longerHistoryReturnPct: tenYear,
    });
    expect(requestedFive.returnPct).toBeCloseTo(fiveYear, 6);
    expect(requestedFive.returnPct).not.toBeCloseTo(tenYear, 1);
    expect(requestedFive.available).toBe(true);
  });

  it('returns null when the stock does not have N years of adjusted prices', () => {
    expect(windowCoversYears('2026-04-24', '2026-12-24', 1)).toBe(false);
    expect(windowCoversYears('2026-04-24', '2026-12-24', 3)).toBe(false);
    expect(windowCoversYears('2026-04-24', '2026-12-24', 5)).toBe(false);

    for (const years of [1, 3, 5]) {
      const result = requestedWindowReturn({
        yearsRequested: years,
        ...prices({
          first: 100,
          last: 140,
          start: '2026-04-24',
          end: '2026-12-24',
          days: 160,
        }),
        longerHistoryReturnPct: 48.2,
      });
      expect(result.available).toBe(false);
      expect(result.returnPct).toBeNull();
    }
  });

  it('does not invent a return when an adjusted price is missing', () => {
    expect(annualizedReturnPct(prices({
      first: null,
      last: 120,
      start: '2021-12-25',
      end: '2026-12-24',
      days: 1235,
    }))).toBeNull();
    expect(annualizedReturnPct(prices({
      first: 100,
      last: 0,
      start: '2021-12-25',
      end: '2026-12-24',
      days: 1235,
    }))).toBeNull();
  });

  it('matches the adjusted-price formula on several windows', () => {
    const cases = [
      { first: 100, last: 100, days: 252, expected: 0 },
      { first: 100, last: 121, days: 504, expected: 10 },
      { first: 200, last: 100, days: 252, expected: -50 },
    ];
    for (const row of cases) {
      const years = row.days / 252;
      const got = annualizedReturnPct(prices({
        first: row.first,
        last: row.last,
        start: '2020-01-01',
        end: '2024-01-01',
        days: row.days,
      }));
      const expected = (Math.pow(row.last / row.first, 1 / years) - 1) * 100;
      expect(got).toBeCloseTo(expected, 6);
      expect(got).toBeCloseTo(row.expected, 1);
    }
  });
});

describe('Nifty 50 and sector index comparison', () => {
  it('compares the stock with Nifty 50 for the same window', () => {
    const view = benchmarkComparison({
      yearsRequested: 5,
      stockReturnPct: 12.4,
      stockStart: '2021-12-25',
      stockEnd: '2026-12-24',
      niftyReturnPct: 9.1,
      niftyStart: '2021-12-25',
      niftyEnd: '2026-12-24',
      sectorIndexReturnPct: 7.5,
      sectorIndexLabel: 'Nifty Bank',
      sectorStart: '2021-12-25',
      sectorEnd: '2026-12-24',
    });
    expect(view.stock.returnPct).toBe(12.4);
    expect(view.nifty.available).toBe(true);
    expect(view.nifty.returnPct).toBe(9.1);
    expect(view.nifty.label).toMatch(/Nifty 50/);
    expect(view.sector.available).toBe(true);
    expect(view.sector.returnPct).toBe(7.5);
    expect(view.sector.label).toMatch(/Nifty Bank/);
  });

  it('shows Not available when Nifty 50 or the sector index has no same-window return', () => {
    const missing = benchmarkComparison({
      yearsRequested: 5,
      stockReturnPct: 12.4,
      stockStart: '2021-12-25',
      stockEnd: '2026-12-24',
      niftyReturnPct: null,
      sectorIndexReturnPct: null,
    });
    expect(missing.nifty.available).toBe(false);
    expect(missing.nifty.returnPct).toBeNull();
    expect(missing.nifty.text).toMatch(/Not available/);
    expect(missing.sector.available).toBe(false);
    expect(missing.sector.returnPct).toBeNull();
    expect(missing.sector.text).toMatch(/Not available/);

    const wrongWindow = benchmarkComparison({
      yearsRequested: 5,
      stockReturnPct: 12.4,
      stockStart: '2021-12-25',
      stockEnd: '2026-12-24',
      niftyReturnPct: 18.0,
      niftyStart: '2016-12-26',
      niftyEnd: '2026-12-24',
      sectorIndexReturnPct: 4.2,
      sectorIndexLabel: 'Nifty Bank',
      sectorStart: '2016-12-26',
      sectorEnd: '2026-12-24',
    });
    expect(wrongWindow.nifty.available).toBe(false);
    expect(wrongWindow.nifty.returnPct).toBeNull();
    expect(wrongWindow.sector.available).toBe(false);
    expect(wrongWindow.sector.returnPct).toBeNull();
  });
});

describe('Sharpe label', () => {
  it('names the Sharpe ratio, its risk-free rate, and the period', () => {
    const label = sharpeLabel({
      sharpe: 0.26,
      riskFreeRatePct: 6.5,
      yearsRequested: 10,
      startDate: '2016-12-26',
      endDate: '2026-12-24',
    });
    expect(label).toMatch(/Sharpe/);
    expect(label).toMatch(/6\.5%/);
    expect(label).toMatch(/risk-free/i);
    expect(label).toMatch(/10 years/);
    expect(label).toMatch(/2016-12-26/);
    expect(label).toMatch(/2026-12-24/);
  });

  it('does not label a Sharpe ratio when the value or period is missing', () => {
    expect(sharpeLabel({
      sharpe: null,
      riskFreeRatePct: 6.5,
      yearsRequested: 5,
      startDate: '2021-12-25',
      endDate: '2026-12-24',
    })).toMatch(/Not available/);
    expect(sharpeLabel({
      sharpe: 0.4,
      riskFreeRatePct: 6.5,
      yearsRequested: 5,
      startDate: null,
      endDate: '2026-12-24',
    })).toMatch(/Not available/);
  });
});

describe('plan returns and risk for every stock', () => {
  const holding = { symbol: 'TESTCO', quantity: 10, price: 250, averagePrice: 200, value: 2500 };

  it('shows the N-year return from adjusted prices and hides a longer return', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'TESTCO',
        found: true,
        source: 'YAHOO_LIVE',
        yearsRequested: 5,
        trading_days: 1235,
        start_date: '2021-12-25',
        end_date: '2026-12-24',
        first_tr_close: 180,
        last_tr_close: 250,
        last_raw_close: 250,
        cagrPct: 9.8,
        annualizedVolPct: 20,
        maxDrawdownPct: -18,
        rsi14: 50,
        sma50: 240,
        sma200: 220,
        sma252: 220,
        sharpeVsRf65: 0.4,
        recentSeries: [],
      },
      holding,
      totalPortfolioInr: 200000,
    });
    const growth = plan.healthChecks.find((check) => check.id === 'growth');
    const fiveYear = annualizedReturnPct(prices({
      first: 180,
      last: 250,
      start: '2021-12-25',
      end: '2026-12-24',
      days: 1235,
    }));
    expect(growth.headlineValue).toMatch(new RegExp(`${fiveYear.toFixed(1)}%`));
    expect(growth.headlineValue).not.toMatch(/9\.8%/);
    expect(JSON.stringify(growth)).toMatch(/Nifty 50/);
    expect(JSON.stringify(growth)).toMatch(/Not available/);
  });

  it('shows Not available for a 1, 3, or 5-year return when the stock is listed 8 months', () => {
    for (const years of [1, 3, 5]) {
      const plan = buildDeepAnalysisPlan({
        stock: {
          symbol: 'NEWCO',
          found: true,
          source: 'YAHOO_LIVE',
          yearsRequested: years,
          trading_days: 160,
          start_date: '2026-04-24',
          end_date: '2026-12-24',
          first_tr_close: 100,
          last_tr_close: 140,
          last_raw_close: 140,
          cagrPct: 48.2,
          annualizedVolPct: 22,
          maxDrawdownPct: -9,
          rsi14: 55,
          sma50: 130,
          recentSeries: [],
        },
        holding: { symbol: 'NEWCO', quantity: 4, price: 140, averagePrice: 120, value: 560 },
        totalPortfolioInr: 200000,
      });
      const growth = plan.healthChecks.find((check) => check.id === 'growth');
      expect(growth.headlineValue).toBe("+40.0% total return (observed window)");
      expect(growth.score).toBeNull();
      expect(JSON.stringify(plan)).not.toMatch(/48\.2%/);
    }
  });

  it('labels Sharpe with the risk-free rate and period on the reward check', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'TESTCO',
        found: true,
        source: 'YAHOO_LIVE',
        yearsRequested: 10,
        trading_days: 2471,
        start_date: '2016-12-26',
        end_date: '2026-12-24',
        first_tr_close: 100,
        last_tr_close: 250,
        last_raw_close: 250,
        cagrPct: 9.6,
        annualizedVolPct: 22,
        maxDrawdownPct: -30,
        rsi14: 50,
        sma50: 240,
        sma200: 220,
        sma252: 220,
        sharpeVsRf65: 0.26,
        sharpeRiskFreeRatePct: 6.5,
        recentSeries: [],
      },
      holding,
      totalPortfolioInr: 200000,
    });
    const reward = plan.healthChecks.find((check) => check.id === 'reward');
    const blob = `${reward.headlineValue} ${reward.plainMeaning}`;
    expect(blob).toMatch(/Sharpe/);
    expect(blob).toMatch(/6\.5%/);
    expect(blob).toMatch(/risk-free/i);
    expect(blob).toMatch(/10 years/);
    expect(blob).not.toMatch(/extra-return score/);
  });
});
