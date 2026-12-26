import { describe, expect, it } from 'vitest';
import {
  buildFifoLots,
  holdingPeriodLabel,
  sectorAverageText,
  taxNoteForLots,
  tradesFromKiteResults,
} from '../deepAnalysisTax.js';
import { buildDeepAnalysisPlan } from '../deepAnalysisPlan.js';
import { EQUITY_DELIVERY } from '../../services/strategy/taxRates.js';

const asOf = '2026-12-24';

describe('tradebook FIFO lots', () => {
  it('keeps the oldest unsold shares after a later sale', () => {
    const lots = buildFifoLots({
      symbol: 'TESTCO',
      asOf,
      trades: [
        { symbol: 'TESTCO', side: 'buy', quantity: 10, price: 100, date: '2024-01-10' },
        { symbol: 'TESTCO', side: 'buy', quantity: 5, price: 120, date: '2025-06-01' },
        { symbol: 'TESTCO', side: 'sell', quantity: 4, price: 130, date: '2026-01-15' },
      ],
    });
    expect(lots).toEqual([
      { symbol: 'TESTCO', quantity: 6, price: 100, acquiredOn: '2024-01-10' },
      { symbol: 'TESTCO', quantity: 5, price: 120, acquiredOn: '2025-06-01' },
    ]);
  });

  it('applies a split to open lots and dates bonus shares on the bonus day', () => {
    const lots = buildFifoLots({
      symbol: 'TESTCO',
      asOf,
      trades: [
        { symbol: 'TESTCO', side: 'buy', quantity: 10, price: 200, date: '2024-01-10' },
      ],
      corporateActions: [
        { symbol: 'TESTCO', date: '2025-01-10', type: 'SPLIT', ratio: 2 },
        { symbol: 'TESTCO', date: '2025-06-10', type: 'BONUS', ratio: 1 },
      ],
    });
    expect(lots).toEqual([
      { symbol: 'TESTCO', quantity: 20, price: 100, acquiredOn: '2024-01-10' },
      { symbol: 'TESTCO', quantity: 20, price: 0, acquiredOn: '2025-06-10' },
    ]);
  });

  it('reads buy and sell fills from the saved Kite tradebook', () => {
    const trades = tradesFromKiteResults([
      {
        name: 'get_trades',
        ok: true,
        data: [
          {
            tradingsymbol: 'TESTCO',
            transaction_type: 'BUY',
            quantity: 8,
            average_price: 50,
            fill_timestamp: '2026-03-02T10:15:00+05:30',
          },
        ],
      },
    ]);
    expect(trades).toEqual([
      { symbol: 'TESTCO', side: 'buy', quantity: 8, price: 50, date: '2026-03-02' },
    ]);
  });
});

describe('holding period and tax copy', () => {
  it('says Holding period unknown when there are no lots', () => {
    expect(holdingPeriodLabel([])).toBe('Holding period unknown');
    expect(holdingPeriodLabel(null)).toBe('Holding period unknown');
  });

  it('uses the listed-equity config rates, cess, and the yearly long-term exemption', () => {
    const note = taxNoteForLots({
      lots: [{ symbol: 'TESTCO', quantity: 10, price: 100, acquiredOn: '2024-01-10' }],
      asOf,
      instrument: 'equity',
      salePrice: 140,
      realizedLongTermGainInr: 0,
      rates: EQUITY_DELIVERY,
    });
    expect(note).toMatch(/12\.5%/);
    expect(note).toMatch(/1\.25 lakh|125,000|1,25,000/);
    expect(note).toMatch(/cess/i);
    expect(note).toMatch(/surcharge/i);
    expect(note).not.toMatch(/Holding period unknown/);
  });

  it('does not apply equity rates to an ETF or REIT', () => {
    const note = taxNoteForLots({
      lots: [{ symbol: 'TESTETF', quantity: 10, price: 100, acquiredOn: '2024-01-10' }],
      asOf,
      instrument: 'etf',
      salePrice: 140,
      rates: EQUITY_DELIVERY,
    });
    expect(note).toMatch(/Not available/);
    expect(note).not.toMatch(/12\.5%/);
    expect(note).not.toMatch(/20%/);
  });

  it('shows a loss as a loss', () => {
    const note = taxNoteForLots({
      lots: [{ symbol: 'TESTCO', quantity: 10, price: 200, acquiredOn: '2026-06-01' }],
      asOf,
      instrument: 'equity',
      salePrice: 150,
      rates: EQUITY_DELIVERY,
    });
    expect(note).toMatch(/loss/i);
    expect(note).not.toMatch(/book profit|profit booking/i);
  });
});

describe('sector average', () => {
  it('does not show an average when fewer than 3 stocks were checked', () => {
    expect(sectorAverageText({ stock_count: 2, avg_total_return_pct: 14.2 })).toBe('Not available');
    expect(sectorAverageText({ stock_count: 3, avg_total_return_pct: 14.2 })).toMatch(/14\.2/);
  });
});

describe('plan tax, loss wording, and checklist', () => {
  const stock = {
    symbol: 'TESTCO',
    found: true,
    source: 'YAHOO_LIVE',
    yearsRequested: 10,
    trading_days: 2471,
    start_date: '2016-12-26',
    end_date: '2026-12-24',
    last_raw_close: 150,
    cagrPct: 8,
    annualizedVolPct: 20,
    maxDrawdownPct: -20,
    rsi14: 50,
    sma50: 148,
    sma200: 140,
    sma252: 140,
    sharpeVsRf65: 0.3,
    adv20_inr: 20e7,
    recentSeries: [],
  };

  it('shows Holding period unknown when the tradebook has no lots', () => {
    const plan = buildDeepAnalysisPlan({
      stock,
      holding: { symbol: 'TESTCO', quantity: 10, price: 150, averagePrice: 120, value: 1500 },
      totalPortfolioInr: 100000,
      taxLot: null,
      tradebookLots: [],
    });
    expect(plan.guardrails.taxNote).toMatch(/Holding period unknown/);
    expect(JSON.stringify(plan)).not.toMatch(/Held for \d+ days/);
  });

  it('does not use book-profit wording on a losing position', () => {
    const plan = buildDeepAnalysisPlan({
      stock,
      holding: { symbol: 'TESTCO', quantity: 400, price: 150, averagePrice: 220, value: 60000 },
      totalPortfolioInr: 100000,
      tradebookLots: [{ symbol: 'TESTCO', quantity: 400, price: 220, acquiredOn: '2025-01-10' }],
    });
    const blob = JSON.stringify(plan);
    expect(blob).not.toMatch(/book profit|profit booking|profit-booking|Book up/i);
    expect(blob).toMatch(/loss/i);
  });

  it('keeps only checklist items that are triggered for this stock', () => {
    const calm = buildDeepAnalysisPlan({
      stock,
      holding: { symbol: 'TESTCO', quantity: 2, price: 150, averagePrice: 120, value: 300 },
      totalPortfolioInr: 100000,
      tradebookLots: [{ symbol: 'TESTCO', quantity: 2, price: 120, acquiredOn: '2024-01-10' }],
    });
    expect(calm.checklist.every((item) => item.triggered)).toBe(true);
    expect(calm.checklist.some((item) => /healthy size check/i.test(item.text))).toBe(false);

    const oversized = buildDeepAnalysisPlan({
      stock,
      holding: { symbol: 'TESTCO', quantity: 400, price: 150, averagePrice: 120, value: 60000 },
      totalPortfolioInr: 100000,
      tradebookLots: [{ symbol: 'TESTCO', quantity: 400, price: 120, acquiredOn: '2024-01-10' }],
    });
    expect(oversized.checklist.some((item) => /comfort limit|safe size|above/i.test(item.text))).toBe(true);
    expect(oversized.checklist.every((item) => item.triggered)).toBe(true);
  });
});
