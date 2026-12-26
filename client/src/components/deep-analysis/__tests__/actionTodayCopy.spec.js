import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDeepAnalysisPlan } from '../../../utils/deepAnalysisPlan.js';

describe('Deep Analysis action-today copy', () => {
  const planView = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');

  it('tells a holder to keep holding in plain words, without a ₹0 trade amount', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'INFY',
        sector: 'IT',
        found: true,
        last_raw_close: 1600,
        cagrPct: 16.5,
        annualizedVolPct: 21.0,
        maxDrawdownPct: -24.5,
        rsi14: 54,
        sma50: 1540,
        sma200: 1460,
        sma252: 1460,
        recentSeries: Array.from({ length: 220 }, (_, i) => {
          const close = 1600 - i * 1.1;
          return { trade_date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, split_adj_close: close, raw_close: close };
        }),
      },
      holding: { symbol: 'INFY', quantity: 50, price: 1600, averagePrice: 1400, value: 80000 },
      totalPortfolioInr: 1000000,
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
    });

    expect(plan.amountRange.kind).toBe('hold');
    expect(plan.amountRange.label).toBe('What to do today');
    expect(planView).toContain('Keep holding');
    expect(planView).not.toContain('₹0 today (Keep holding)');
    expect(planView).not.toContain('Action today');
  });

  it('tells someone not to buy a weak unowned stock, without a ₹0 amount headline', () => {
    expect(planView).toContain('Do not buy now');
    expect(planView).not.toContain('₹0 (Do not buy now)');
  });

  it('does not tell a below-cost caution holder to sell at both the average and the analyst profit-booking zone', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'LICI',
        sector: 'Insurance',
        found: true,
        source: 'YAHOO_LIVE',
        last_raw_close: 401.5,
        cagrPct: -0.74,
        annualizedVolPct: 28.0,
        maxDrawdownPct: -42.0,
        rsi14: 42,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
        recentSeries: [],
      },
      holding: { symbol: 'LICI', quantity: 760, price: 401.5, averagePrice: 402.58, value: 305140 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      analystBrief: {
        symbol: 'LICI',
        target: '522',
        median: '510',
        low: '400',
        high: '690',
      },
    });

    expect(plan.verdict.code).toBe('caution');
    expect(plan.action.code).toBe('sell');
    expect(plan.action.title).toMatch(/Wait to sell LICI until the price is back at your average/);
    expect(plan.nextSteps[0].triggerText).toBe('At or above ₹402.58');
    expect(plan.priceZones.trimReviewPrice).toBe(522);
    expect(plan.priceZones.stretchSellPrice).toBe(690);

    const zoneCopy = planView.slice(
      planView.indexOf('zone-tile--mixed'),
      planView.indexOf('<h4>Your Exact Next Steps</h4>'),
    );
    expect(zoneCopy).toContain("plan.action.code === 'sell'");
    expect(zoneCopy).toMatch(/Follow Your Exact Next Steps for when to sell/);
    expect(zoneCopy).toMatch(/v-else[\s\S]*Consider trimming extra shares here if \{\{ plan\.symbol \}\} grows larger than the safe size for this rating/);
    expect(zoneCopy).not.toMatch(/<p>Consider trimming extra shares here if \{\{ plan\.symbol \}\} grows larger than the safe size for this rating\.<\/p>/);
  });

  it('prices a waiting trim share count at the analyst sell line, not at today’s price', () => {
    expect(planView).toMatch(/plan\.amountRange\.sharePrice/);
    expect(planView).not.toMatch(/formatSharesLabel\(plan\.amountRange\.minShares, plan\.amountRange\.maxShares\) \}\} at\s+\{\{ formatPricePlain\(plan\.position\.currentPrice\) \}\}\/share/);
  });

  it('renders the staggered sell ladder title, tab, and core copy from the plan instead of fixed profit-booking text', () => {
    const staggered = planView.slice(
      planView.indexOf('<!-- 3b. Staggered'),
      planView.indexOf('<!-- 4. Exact Step-by-Step'),
    );
    expect(staggered).toMatch(/profitLadder\.title/);
    expect(staggered).toMatch(/profitLadder\.tabLabel/);
    expect(staggered).toMatch(/profitLadder\.coreWhy/);
    expect(staggered).toMatch(/v-if="plan\.staggeredStrategy\.profitLadder\.showCore"/);
    expect(staggered).not.toContain('after booking partial profits along the way');
    expect(staggered).not.toMatch(/>\s*Profit-Booking \(\{\{/);
  });

  it('does not tell a caution holder to trim profit when the stake is already a sell plan', () => {
    const plan = buildDeepAnalysisPlan({
      stock: {
        symbol: 'LICI',
        sector: 'Insurance',
        found: true,
        source: 'YAHOO_LIVE',
        last_raw_close: 401.5,
        cagrPct: -0.74,
        annualizedVolPct: 28.0,
        maxDrawdownPct: -42.0,
        rsi14: 42,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
        recentSeries: [],
      },
      holding: { symbol: 'LICI', quantity: 760, price: 401.5, averagePrice: 402.58, value: 305140 },
      totalPortfolioInr: 6270304,
      cashAvailableInr: 550,
      analystBrief: { symbol: 'LICI', target: '522', median: '510', low: '400', high: '690' },
    });

    expect(plan.action.code).toBe('sell');
    expect(plan.guardrails.downgradeTriggers.join(' ')).not.toMatch(/trim some profit/i);
    expect(plan.guardrails.downgradeTriggers.join(' ')).toMatch(/Exact Next Steps|sell/i);
  });

  it('does not say an already oversized trim should wait until the stake grows larger', () => {
    expect(planView).toContain('plan.action.code === \'trim\'');
    expect(planView).toMatch(/already above the safe size for this rating/i);
  });

  it('tells a trim holder that the second half is counted at the higher target', () => {
    expect(planView).toMatch(/second half is counted at/i);
  });

  it('does not offer buy zones or a buy ladder on a caution sell plan', () => {
    const zones = planView.slice(
      planView.indexOf('zone-grid'),
      planView.indexOf('<!-- 3b. Staggered'),
    );
    expect(zones).toContain("plan.action.code !== 'sell'");
    expect(zones).toMatch(/Strong dip buy zone/);
    const staggered = planView.slice(
      planView.indexOf('<!-- 3b. Staggered'),
      planView.indexOf('<!-- 4. Exact Step-by-Step'),
    );
    expect(staggered).toContain("plan.action.code !== 'sell'");
  });
});
