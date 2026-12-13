import { breakEvenGain } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

const VERBS = {
  large: { verbLabel: 'See why this is large', step: 'learn' },
  moved: { verbLabel: 'Read what moved it', step: 'news' },
  breakeven: { verbLabel: 'See what break-even means', step: 'learn' },
  lesson: { verbLabel: 'Open the lesson', step: 'learn' },
  return: { verbLabel: 'See what this return means', step: 'learn' },
};

function num(value) {
  if (value == null || value === '') return null;
  const amount = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : null;
}

function emptyBook(book) {
  return {
    book,
    empty: true,
    rows: [],
    dayRupees: null,
    dividendRupees: null,
    dividendSkipped: 0,
  };
}

function shareValue(row) {
  const direct = num(row.value);
  if (direct != null && direct > 0) return direct;
  const qty = num(row.quantity);
  const price = num(row.price ?? row.lastPrice ?? row.last);
  if (qty != null && price != null && qty > 0) return qty * price;
  return null;
}

function fundValue(row) {
  const current = num(row.current ?? row.value ?? row.lastPrice);
  return current != null && current > 0 ? current : null;
}

function yieldFor(row, dividendYields) {
  const own = num(row.dividendYield ?? row.dividend_yield);
  if (own != null) return own;
  const symbol = String(row.symbol || '').trim().toUpperCase();
  if (!symbol || !dividendYields) return null;
  return num(dividendYields[symbol] ?? dividendYields[row.symbol]);
}

function verbFor(kind, { overCap, mover, down }) {
  if (overCap) return 'large';
  if (kind === 'share' && mover) return 'moved';
  if (down) return 'breakeven';
  return kind === 'fund' ? 'return' : 'lesson';
}

/**
 * One row of facts for a connected share or fund book.
 * Dividend rupees stay null when no yield is on file. The verb is a review step, not a trade.
 */
export function buildBookFacts({
  book = 'shares',
  rows = [],
  cap = T.SINGLE_STOCK_OK,
  dividendYields = {},
} = {}) {
  const kind = book === 'funds' ? 'fund' : 'share';
  const priced = [];
  for (const raw of rows || []) {
    const value = kind === 'fund' ? fundValue(raw) : shareValue(raw);
    if (value == null) continue;
    const symbol = String(raw.symbol || '').trim();
    const id = kind === 'fund'
      ? String(raw.id || raw.name || '').trim()
      : symbol;
    if (!id) continue;
    const invested = kind === 'fund'
      ? num(raw.invested ?? raw.averagePrice)
      : (() => {
        const average = num(raw.average ?? raw.averagePrice);
        const qty = num(raw.quantity);
        if (average != null && qty != null) return qty * average;
        const pnl = num(raw.pnl);
        return pnl != null ? value - pnl : null;
      })();
    const pnlField = num(raw.pnl);
    const pnl = pnlField != null ? pnlField : (invested != null ? value - invested : null);
    const dayRupees = kind === 'fund' ? null : num(raw.dayChange ?? raw.day_change);
    const yieldRatio = kind === 'fund' ? null : yieldFor(raw, dividendYields);
    priced.push({
      id,
      symbol: kind === 'fund' ? '' : symbol,
      name: String(raw.name || '').trim(),
      kind,
      category: kind === 'fund' ? String(raw.category || '').trim() : '',
      xirr: kind === 'fund' ? num(raw.xirr) : null,
      value,
      invested,
      pnl,
      dayRupees,
      dividendYield: yieldRatio,
      dividendRupees: yieldRatio != null ? value * yieldRatio : null,
    });
  }

  if (!priced.length) return emptyBook(kind === 'fund' ? 'funds' : 'shares');

  const total = priced.reduce((sum, row) => sum + row.value, 0);
  const mover = priced
    .filter((row) => row.dayRupees != null && row.dayRupees !== 0)
    .sort((a, b) => Math.abs(b.dayRupees) - Math.abs(a.dayRupees) || a.id.localeCompare(b.id))[0];

  const withWeight = priced
    .map((row) => {
      const weight = total > 0 ? row.value / total : 0;
      const returnPct = row.invested != null && row.invested !== 0
        ? (row.value - row.invested) / row.invested
        : null;
      const down = (row.pnl != null && row.pnl < 0) || (returnPct != null && returnPct < 0);
      const verb = verbFor(kind, {
        overCap: weight > cap,
        mover: mover != null && mover.id === row.id,
        down,
      });
      return {
        ...row,
        weight,
        returnPct,
        breakEven: down && returnPct != null ? breakEvenGain(returnPct) : null,
        verb,
        verbLabel: VERBS[verb].verbLabel,
        step: VERBS[verb].step,
      };
    })
    .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));

  const dayKnown = withWeight.filter((row) => row.dayRupees != null);
  const dividendKnown = withWeight.filter((row) => row.dividendRupees != null);
  return {
    book: kind === 'fund' ? 'funds' : 'shares',
    empty: false,
    rows: withWeight,
    dayRupees: kind === 'fund' || !dayKnown.length
      ? null
      : dayKnown.reduce((sum, row) => sum + row.dayRupees, 0),
    dividendRupees: kind === 'fund' || !dividendKnown.length
      ? null
      : dividendKnown.reduce((sum, row) => sum + row.dividendRupees, 0),
    dividendSkipped: kind === 'fund'
      ? 0
      : withWeight.filter((row) => row.dividendRupees == null).length,
  };
}
