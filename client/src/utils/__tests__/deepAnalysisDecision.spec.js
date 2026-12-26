import { describe, expect, it } from 'vitest';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
import {
  decidePosition,
  resolveSizeCap,
  roundUpToLot,
} from '../deepAnalysisDecision.js';

function healthyStock(overrides = {}) {
  return {
    symbol: 'TESTCO',
    sector: 'Chemicals',
    found: true,
    source: 'YAHOO_LIVE',
    yearsRequested: 10,
    trading_days: 252,
    start_date: '2026-01-02',
    end_date: '2026-12-24',
    last_raw_close: 100,
    drawdownRecovered: true,
    cagrPct: 12,
    annualizedVolPct: 18,
    maxDrawdownPct: -22,
    rsi14: 52,
    sma50: 98,
    sma200: 94,
    sma252: 94,
    sharpeVsRf65: 0.4,
    adv20_inr: 20e7,
    recentSeries: Array.from({ length: 220 }, (_, i) => {
      const close = 100 - i * 0.02;
      return {
        trade_date: `2026-06-${String((i % 28) + 1).padStart(2, '0')}`,
        split_adj_close: close,
        raw_close: close,
        raw_high: close + 1,
        raw_low: close - 1,
      };
    }),
    ...overrides,
  };
}

describe('Task 5 decision engine', () => {
  it('uses the user cap when there is no rating cap', () => {
    expect(resolveSizeCap({ ratingCap: null, userCap: 0.12 })).toBe(0.12);
  });

  it('never lets the rating cap exceed the user cap', () => {
    expect(resolveSizeCap({ ratingCap: 0.16, userCap: 0.12 })).toBe(0.12);
    expect(resolveSizeCap({ ratingCap: 0.10, userCap: 0.12 })).toBe(0.10);
  });

  it('rounds a share count up to the lot size', () => {
    expect(roundUpToLot(10.1, 5)).toBe(15);
    expect(roundUpToLot(10, 5)).toBe(10);
  });

  it('trims only the excess over the cap, at the held quantity and sellable shares', () => {
    const decision = decidePosition({
      qty: 200,
      sellableQty: 200,
      price: 100,
      portfolioValue: 100000,
      ratingCap: 0.10,
      userCap: 0.12,
      lotSize: 1,
      blocked: false,
    });
    expect(decision.state).toBe('OVER_CAP');
    expect(decision.cap).toBe(0.10);
    expect(decision.excessInr).toBe(10000);
    expect(decision.trimShares).toBe(100);
    expect(decision.profitShares).toBe(0);
    expect(decision.keepShares).toBe(100);
    expect(decision.trimPrice).toBe(100);
  });

  it('cannot trim more than sellable shares and reports what remains above the cap', () => {
    const decision = decidePosition({
      qty: 200,
      sellableQty: 40,
      price: 100,
      portfolioValue: 100000,
      ratingCap: 0.10,
      userCap: 0.12,
      lotSize: 1,
      blocked: false,
    });
    expect(decision.trimShares).toBe(40);
    expect(decision.keepShares).toBe(160);
    expect(decision.remainingShares).toBe(60);
    expect(decision.remainingNote).toMatch(/60/);
  });

  it('leaves profit booking off and keeps every share at or below the cap', () => {
    const decision = decidePosition({
      qty: 80,
      sellableQty: 80,
      price: 100,
      portfolioValue: 100000,
      ratingCap: 0.10,
      userCap: 0.12,
      lotSize: 1,
      blocked: false,
    });
    expect(decision.state).toBe('AT_OR_BELOW_CAP');
    expect(decision.trimShares).toBe(0);
    expect(decision.profitTranches).toEqual([]);
    expect(decision.keepShares).toBe(80);
  });

  it('blocks action when price or quantity is missing', () => {
    const decision = decidePosition({
      qty: null,
      sellableQty: null,
      price: 100,
      portfolioValue: 100000,
      userCap: 0.12,
      blocked: true,
    });
    expect(decision.state).toBe('BLOCKED');
    expect(decision.trimShares).toBe(0);
  });

  it('shows the sell order as a ratio of average daily volume', () => {
    const decision = decidePosition({
      qty: 200,
      sellableQty: 200,
      price: 100,
      portfolioValue: 100000,
      ratingCap: 0.10,
      userCap: 0.12,
      lotSize: 1,
      blocked: false,
      advInr: 50000,
    });
    expect(decision.advRatio).toBe(0.2);
    expect(decision.advNote).toMatch(/0\.2/);
  });
});

describe('Task 5 plan surfaces', () => {
  it('makes the top card, next steps, and ladder sell the same share count', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: {
        symbol: 'TESTCO',
        quantity: 200,
        settledQty: 200,
        sellableQty: 200,
        price: 100,
        averagePrice: 90,
        value: 20000,
      },
      totalPortfolioInr: 100000,
      cashAvailableInr: 1000,
      riskStyle: 'balanced',
      userCap: 0.12,
      ratingCap: 0.10,
    });

    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.amountRange.maxShares).toBe(plan.decision.trimShares);
    const stepSold = plan.nextSteps
      .filter((step) => /sell|trim|reduce/i.test(step.actionLabel))
      .reduce((sum, step) => sum + step.maxShares, 0);
    const ladderSold = plan.staggeredStrategy.profitLadder.tranches
      .reduce((sum, row) => sum + row.shares, 0);
    expect(stepSold).toBe(plan.decision.trimShares);
    expect(ladderSold).toBe(plan.decision.trimShares);
    expect(plan.staggeredStrategy.profitLadder.coreShares).toBe(plan.decision.keepShares);
    expect(ladderSold + plan.staggeredStrategy.profitLadder.coreShares).toBe(200);
    expect(plan.amountRange.sharePrice).toBe(100);
  });

  it('prints the same size cap the decision used when there is no headline rating', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'HDFCBANK',
        sector: 'Banks',
        fundamentals: { sector: 'Financial Services', industry: 'Banks - Regional', source: 'YAHOO_LIVE_FUNDAMENTALS' },
      }),
      holding: {
        symbol: 'HDFCBANK',
        quantity: 112,
        settledQty: 112,
        sellableQty: 112,
        price: 100,
        averagePrice: 90,
        value: 11200,
      },
      totalPortfolioInr: 100000,
      cashAvailableInr: 0,
      riskStyle: 'balanced',
    });
    expect(plan.overallRating.score).toBeNull();
    expect(plan.decision.cap).toBe(0.12);
    expect(plan.position.targetWeightMaxPct).toBe(12);
    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(plan.staggeredStrategy.buyLadder?.summary || '').not.toMatch(/10% safe/);
  });

  it('does not show buy text while the holding is over the cap', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: {
        symbol: 'TESTCO',
        quantity: 200,
        settledQty: 200,
        sellableQty: 200,
        price: 100,
        averagePrice: 90,
        value: 20000,
      },
      totalPortfolioInr: 100000,
      cashAvailableInr: 50000,
      riskStyle: 'balanced',
      userCap: 0.12,
      ratingCap: 0.10,
    });
    const blob = [
      plan.action.code,
      plan.action.badge,
      plan.action.title,
      plan.action.subtitle,
      ...plan.nextSteps.map((step) => `${step.actionLabel} ${step.reason}`),
      plan.staggeredStrategy.buyLadder?.summary,
    ].join(' ');
    expect(blob).not.toMatch(/\b(buy|add)\b/i);
  });

  it('removes month and week timelines from next steps', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock(),
      holding: null,
      totalPortfolioInr: 100000,
      cashAvailableInr: 20000,
      riskStyle: 'balanced',
    });
    const timings = plan.nextSteps.map((step) => step.timing).join(' ');
    expect(timings).not.toMatch(/1–2 months|2–4 weeks|1-2 months|2-4 weeks/);
  });

  it('keeps a converted hold on the same keep count in next steps and the ladder', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({ symbol: 'HDFCBANK', sector: 'Banks', last_raw_close: 861.2, sma50: 800.61, sma200: 807.93, sma252: 807.93, cagrPct: 12.6 }),
      holding: { symbol: 'HDFCBANK', quantity: 100, price: 861.2, averagePrice: 711.67, value: 86120 },
      totalPortfolioInr: 783720,
      cashAvailableInr: 0,
      riskStyle: 'balanced',
      analystBrief: { symbol: 'HDFCBANK', target: '973', median: '955', low: '830', high: '1270' },
    });
    expect(plan.decision.state).toBe('AT_OR_BELOW_CAP');
    expect(plan.action.code).toBe('hold');
    expect(plan.nextSteps.some((step) => /core stake|trim|sell/i.test(step.actionLabel))).toBe(false);
    expect(plan.staggeredStrategy.profitLadder.coreShares).toBe(plan.decision.keepShares);
    expect(plan.staggeredStrategy.profitLadder.coreWhy).not.toMatch(/booking partial profits/i);
    expect(plan.waitForAverageAvailable).toBe(false);
    expect(plan.action.title).toBe('No size trim is needed for HDFCBANK today');
    expect(plan.staggeredStrategy.profitLadder.summary).toMatch(/profit booking below the cap is off/i);
    expect(plan.guardrails.downgradeTriggers.join(' ')).not.toMatch(/trim some profit/i);
  });

  it('does not wait for the average buy price when a size trim is due', () => {
    const plan = buildDeepAnalysisPlan({
      stock: healthyStock({
        symbol: 'LICI',
        sector: 'Insurance',
        last_raw_close: 401.5,
        cagrPct: -2.4,
        annualizedVolPct: 44,
        maxDrawdownPct: -62,
        rsi14: 28,
        sma50: 401.75,
        sma200: 410.11,
        sma252: 410.11,
      }),
      holding: { symbol: 'LICI', quantity: 760, price: 401.5, averagePrice: 402, value: 305140 },
      totalPortfolioInr: 305140,
      cashAvailableInr: 0,
    });
    expect(plan.decision.state).toBe('OVER_CAP');
    expect(plan.action.code).toBe('trim');
    expect(plan.amountRange.sharePrice).toBe(401.5);
    expect(plan.nextSteps[0].triggerPrice).toBe(401.5);
    expect(plan.waitForAverageAvailable).toBe(false);
  });
});
