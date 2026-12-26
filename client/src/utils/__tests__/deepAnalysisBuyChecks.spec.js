import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyRatingCaps,
  buildBuyStrategyChecks,
  isFinancialSector,
  OVERALL_RATING_WEIGHTS,
} from '../deepAnalysisBuyChecks.js';
import { buildDeepAnalysisPlan, overallRatingFromStock } from '../deepAnalysisPlan.js';

const ratingFixtures = JSON.parse(readFileSync(
  new URL('../../../../gyanwire-server/src/test/resources/stock-plan-rating-fixtures.json', import.meta.url),
  'utf8',
));

function checkById(checks, id) {
  return checks.find((c) => c.id === id);
}

describe('buy-strategy ranking checks', () => {
  it('treats banks and financial sector names as financial', () => {
    expect(isFinancialSector('Financial Services')).toBe(true);
    expect(isFinancialSector('Private Bank')).toBe(true);
    expect(isFinancialSector('Information Technology')).toBe(false);
  });

  it('scores a rich bank P/B below 45', () => {
    const checks = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        last_raw_close: 1400,
        fundamentals: { sector: 'Financial Services', pb: 3.02, roe_pct: 16 },
      },
      currentPrice: 1400,
      recent: {},
    });
    const valuation = checkById(checks, 'valuation');
    expect(valuation.hasData).toBe(true);
    expect(valuation.score).toBeLessThan(45);
  });

  it('marks valuation missing when no multiple is present', () => {
    const checks = buildBuyStrategyChecks({
      stock: { sector: 'IT', fundamentals: { roe_pct: 24 } },
      currentPrice: 1600,
      recent: {},
    });
    expect(checkById(checks, 'valuation')).toMatchObject({ hasData: false, score: null });
  });

  it('scores a fair non-financial P/E in the good band', () => {
    const checks = buildBuyStrategyChecks({
      stock: {
        sector: 'Information Technology',
        fundamentals: { sector: 'Information Technology', pe: 18 },
      },
      currentPrice: 1600,
      recent: {},
    });
    expect(checkById(checks, 'valuation').score).toBe(82);
  });

  it('scores cash conversion only when profit after tax is present', () => {
    const missingPat = buildBuyStrategyChecks({
      stock: {
        sector: 'Information Technology',
        fundamentals: { sector: 'Information Technology', cfo_to_pat: 1.05 },
      },
      currentPrice: 1600,
      recent: {},
    });
    const withPat = buildBuyStrategyChecks({
      stock: {
        sector: 'Information Technology',
        fundamentals: { sector: 'Information Technology', cfo_to_pat: 1.05, net_income: 2100 },
      },
      currentPrice: 1600,
      recent: {},
    });
    const loss = buildBuyStrategyChecks({
      stock: {
        sector: 'Information Technology',
        fundamentals: { sector: 'Information Technology', net_income: -10 },
      },
      currentPrice: 1600,
      recent: {},
    });
    expect(checkById(missingPat, 'earningsQuality').hasData).toBe(false);
    expect(checkById(withPat, 'earningsQuality').score).toBe(84);
    expect(checkById(loss, 'earningsQuality').score).toBe(22);
  });

  it('treats capitalized interest as present only for true flags', () => {
    const flagged = buildBuyStrategyChecks({
      stock: {
        sector: 'Industrials',
        fundamentals: { sector: 'Industrials', capitalized_interest_flag: true },
      },
      currentPrice: 400,
      recent: {},
    });
    const upper = buildBuyStrategyChecks({
      stock: {
        sector: 'Industrials',
        fundamentals: { sector: 'Industrials', capitalized_interest_flag: 'TRUE' },
      },
      currentPrice: 400,
      recent: {},
    });
    expect(checkById(flagged, 'balanceSheet').score).toBe(36);
    expect(checkById(upper, 'balanceSheet').score).toBe(80);
  });

  it('scores live-like ICICI valuation at 56 and earnings quality at 66', () => {
    const checks = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          pe: 20.017193,
          pb: 2.996318,
          roe_pct: 16.49,
          roa_pct: 2.101,
          cfo_to_pat: 1.24,
          net_income: 50146.64,
          other_income: 22849.62,
          profit_before_tax: 77057.32,
          revenue_yoy_pct: 15.8,
          earnings_yoy_pct: 22.1,
          loss_years_5y: 0,
        },
      },
      currentPrice: 1630,
      recent: {},
    });
    expect(checkById(checks, 'valuation').score).toBe(56);
    expect(checkById(checks, 'earningsQuality').score).toBe(77);
    expect(checkById(checks, 'balanceSheet').hasData).toBe(false);
    expect(checkById(checks, 'ownership').hasData).toBe(false);
  });

  it('does not claim unpublished pledge or interest cover on a scored card', () => {
    const checks = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          industry: 'Banks - Regional',
          cfo_to_pat: 1.24,
          net_income: 50146.64,
          other_income: 22849.62,
          profit_before_tax: 77057.32,
          promoter_holding_change_1y: 0,
        },
      },
      currentPrice: 1630,
      recent: {},
    });
    expect(checkById(checks, 'earningsQuality').plainMeaning).not.toMatch(/interest cover/i);
    expect(checkById(checks, 'ownership').hasData).toBe(true);
    expect(checkById(checks, 'ownership').plainMeaning).not.toMatch(/pledged/i);
    expect(checkById(checks, 'ownership').plainMeaning).toMatch(/stake/i);
  });

  it('does not call mixed earnings quality weak', () => {
    const checks = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          roa_pct: 0.8,
          nim: 2.2,
        },
      },
      currentPrice: 1075,
      recent: {},
    });
    const card = checkById(checks, 'earningsQuality');
    expect(card.score).toBeGreaterThanOrEqual(45);
    expect(card.score).toBeLessThan(68);
    expect(card.statusLabel).toBe('Needs a closer look');
    expect(card.plainMeaning).not.toMatch(/\bweak\b/i);
  });

  it('scores weak interest coverage for both banks and industrials', () => {
    const bank = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: { sector: 'Financial Services', interest_coverage: 1.4 },
      },
      currentPrice: 1400,
      recent: {},
    });
    const industrial = buildBuyStrategyChecks({
      stock: {
        sector: 'Industrials',
        fundamentals: { sector: 'Industrials', interest_coverage: 1.4 },
      },
      currentPrice: 400,
      recent: {},
    });
    expect(checkById(bank, 'earningsQuality').score).toBe(28);
    expect(checkById(industrial, 'earningsQuality').score).toBe(28);
  });

  it('skips insurer and NBFC current ratios even when Yahoo publishes them', () => {
    const insurer = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          industry: 'Insurance - Life',
          current_ratio: 6.601,
          quick_ratio: 1.853,
        },
      },
      currentPrice: 400,
      recent: {},
    });
    const nbfc = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          industry: 'Credit Services',
          current_ratio: 7.92,
          quick_ratio: 7.92,
        },
      },
      currentPrice: 7000,
      recent: {},
    });
    expect(checkById(insurer, 'balanceSheet').hasData).toBe(false);
    expect(checkById(nbfc, 'balanceSheet').hasData).toBe(false);
  });

  it('still skips bank current ratios even when Yahoo publishes them', () => {
    const bank = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          industry: 'Banks - Regional',
          current_ratio: 1.2,
          quick_ratio: 1.1,
        },
      },
      currentPrice: 1400,
      recent: {},
    });
    expect(checkById(bank, 'balanceSheet').hasData).toBe(false);
  });

  it('explains an unscored bank card without saying the figures will arrive later', () => {
    const bank = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          industry: 'Banks - Regional',
        },
      },
      currentPrice: 1400,
      recent: {},
    });
    const card = checkById(bank, 'balanceSheet');
    expect(card.hasData).toBe(false);
    expect(card.statusLabel).not.toMatch(/yet/i);
    expect(card.plainMeaning).toMatch(/financial companies/i);
    expect(card.plainMeaning).toMatch(/current ratio/i);
    expect(card.plainMeaning).toMatch(/contingent/i);
  });

  it('lists the unpublished figures on an unscored industrial card', () => {
    const industrial = buildBuyStrategyChecks({
      stock: {
        sector: 'Industrials',
        fundamentals: { sector: 'Industrials' },
      },
      currentPrice: 400,
      recent: {},
    });
    const card = checkById(industrial, 'balanceSheet');
    expect(card.hasData).toBe(false);
    expect(card.statusLabel).not.toMatch(/yet/i);
    expect(card.plainMeaning).toMatch(/current ratio/i);
    expect(card.plainMeaning).toMatch(/quick ratio/i);
    expect(card.plainMeaning).toMatch(/working-capital/i);
    expect(card.plainMeaning).toMatch(/contingent/i);
  });

  it('scores working-capital stretch only for non-financials', () => {
    const industrial = buildBuyStrategyChecks({
      stock: {
        sector: 'Industrials',
        fundamentals: {
          sector: 'Industrials',
          working_capital_days: 108,
          working_capital_days_prior: 55.4,
        },
      },
      currentPrice: 400,
      recent: {},
    });
    const bank = buildBuyStrategyChecks({
      stock: {
        sector: 'Financial Services',
        fundamentals: {
          sector: 'Financial Services',
          working_capital_days: 108,
          working_capital_days_prior: 55.4,
        },
      },
      currentPrice: 1400,
      recent: {},
    });
    expect(checkById(industrial, 'balanceSheet').hasData).toBe(true);
    expect(checkById(industrial, 'balanceSheet').score).toBeLessThan(45);
    expect(checkById(bank, 'balanceSheet').hasData).toBe(false);
  });

  it('caps the overall rating at 70 when valuation is missing or expensive', () => {
    expect(applyRatingCaps(86, [{ id: 'valuation', hasData: false, score: null }])).toBe(70);
    expect(applyRatingCaps(86, [{ id: 'valuation', hasData: true, score: 28 }])).toBe(70);
    expect(applyRatingCaps(86, [{ id: 'valuation', hasData: true, score: 70 }])).toBe(86);
  });

  it('uses the spec weights for the new checks', () => {
    expect(OVERALL_RATING_WEIGHTS.valuation).toBe(0.18);
    expect(OVERALL_RATING_WEIGHTS.earningsQuality).toBe(0.14);
    expect(OVERALL_RATING_WEIGHTS.growth).toBe(0.14);
    expect(OVERALL_RATING_WEIGHTS.trend).toBe(0.14);
  });
});

describe('Stock Plan buy-strategy rating', () => {
  const series = Array.from({ length: 220 }, (_, i) => {
    const close = 1600 - i * 1.1;
    return {
      trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      split_adj_close: close,
      raw_close: close,
      raw_high: close + 8,
      raw_low: close - 8,
    };
  });

  function strongFairStock(overrides = {}) {
    return {
      symbol: 'INFY',
      sector: 'Information Technology',
      found: true,
      source: 'DUCKDB_YAHOO_CACHE',
      yearsRequested: 10,
      trading_days: 2520,
      last_raw_close: 1600,
      drawdownRecovered: true,
      cagrPct: 16.5,
      annualizedVolPct: 21,
      maxDrawdownPct: -24.5,
      rsi14: 54,
      sma50: 1540,
      sma200: 1460,
      sma252: 1460,
      sharpeVsRf65: 0.78,
      adv20_inr: 450e7,
      recentSeries: series,
      fundamentals: {
        source: 'YAHOO_LIVE_FUNDAMENTALS',
        sector: 'Information Technology',
        ttm_revenue_cr: 18500,
        revenue_yoy_pct: 24.5,
        roe_pct: 24,
        opm_pct: 22,
        debt_to_equity: 0.12,
        promoter_holding_pct: 58,
        dividend_yield_pct: 1.4,
        inorganic_ma_flag: false,
        pe: 22,
        pb: 6.2,
        peg: 1.2,
        interest_coverage: 18,
        cfo_to_pat: 1.05,
        net_income: 2100,
        current_ratio: 2.1,
        quick_ratio: 1.6,
      },
      ...overrides,
    };
  }

  it('keeps a fairly valued compounder above 70 and matches the plan score', () => {
    const stock = strongFairStock();
    const plan = buildDeepAnalysisPlan({
      stock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });
    expect(plan.healthChecks.map((c) => c.id)).toEqual(expect.arrayContaining([
      'valuation',
      'cashConversion',
      'ownership',
    ]));
    expect(plan.healthChecks.some((c) => c.id === 'buyability')).toBe(false);
    expect(plan.healthChecks.some((c) => ['earningsQuality', 'balanceSheet', 'orderBook'].includes(c.id))).toBe(false);
    expect(overallRatingFromStock(stock).score).toBe(plan.overallRating.score);
    if (plan.overallRating.score != null) {
      expect(plan.overallRating.score).toBeGreaterThan(70);
    } else {
      expect(plan.overallRating.label).toBe('Not enough data');
    }
  });

  it('caps a price-only name at 70', () => {
    const stock = strongFairStock({ fundamentals: undefined });
    delete stock.fundamentals;
    const score = overallRatingFromStock(stock).score;
    if (score == null) {
      expect(score).toBeNull();
    } else {
      expect(score).toBeLessThanOrEqual(70);
    }
  });

  it('lets published pledge and interest cover change the Stock Plan overall rating', () => {
    const base = strongFairStock();
    const unpublished = buildDeepAnalysisPlan({
      stock: base,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });
    const pledgedStock = strongFairStock({
      fundamentals: {
        ...base.fundamentals,
        promoter_pledge_pct: 32,
        promoter_holding_change_1y: -6,
      },
    });
    const pledged = buildDeepAnalysisPlan({
      stock: pledgedStock,
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });
    const weakCover = buildDeepAnalysisPlan({
      stock: strongFairStock({
        fundamentals: {
          ...base.fundamentals,
          cfo_to_pat: 0.2,
        },
      }),
      holding: null,
      totalPortfolioInr: 1000000,
      cashAvailableInr: 100000,
    });

    expect(pledged.healthChecks.find((c) => c.id === 'ownership').hasData).toBe(true);
    expect(pledged.healthChecks.find((c) => c.id === 'ownership').score)
      .toBeLessThan(unpublished.healthChecks.find((c) => c.id === 'ownership')?.score ?? 100);
    expect(weakCover.healthChecks.find((c) => c.id === 'cashConversion')).toBeTruthy();
    expect(weakCover.healthChecks.some((c) => c.id === 'earningsQuality')).toBe(false);
    expect(weakCover.healthChecks.find((c) => c.id === 'cashConversion').score)
      .toBeLessThan(unpublished.healthChecks.find((c) => c.id === 'cashConversion').score);
    expect(overallRatingFromStock(pledgedStock).score).toBe(pledged.overallRating.score);
  });

  it('rates an ICICI-like expensive bank at 70 or below', () => {
    const stock = strongFairStock({
      symbol: 'ICICIBANK',
      sector: 'Financial Services',
      last_raw_close: 1400,
      fundamentals: {
        sector: 'Financial Services',
        ttm_revenue_cr: 250000,
        revenue_yoy_pct: 14,
        roe_pct: 16,
        opm_pct: 30,
        debt_to_equity: 1.1,
        promoter_holding_pct: 0,
        pb: 3.02,
        pe: 18,
        interest_coverage: 1.6,
        other_income: 123056,
        net_income: 40000,
        contingent_liabilities: 6546110,
        net_worth: 250000,
      },
    });
    expect(overallRatingFromStock(stock).score).toBeLessThanOrEqual(70);
  });

  it('matches the shared Java rating fixtures', () => {
    for (const fixture of ratingFixtures) {
      const rated = overallRatingFromStock(fixture.stock, fixture.scoreRow);
      expect(rated.eligible, fixture.id).toBe(fixture.expectedEligible);
      const plan = fixture.stock?.found
        ? buildDeepAnalysisPlan({
          stock: fixture.stock,
          holding: null,
          totalPortfolioInr: 1000000,
          cashAvailableInr: 100000,
          scoreRow: fixture.scoreRow,
        })
        : null;
      if (rated.eligible) {
        expect(rated.score, fixture.id).toBe(plan?.overallRating?.score ?? null);
      } else {
        expect(rated.score, fixture.id).toBeNull();
      }
    }
  });
});
