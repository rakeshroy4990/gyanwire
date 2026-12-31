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

function bareSymbol(value) {
  return String(value || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
}

function savedYearly(raw, dividends) {
  if (!dividends) return null;
  const symbol = bareSymbol(raw.symbol);
  const row = dividends[symbol] ?? dividends[raw.symbol];
  if (!row || typeof row !== 'object') return null;
  const quantity = num(raw.quantity);
  const savedQty = num(row.quantity);
  const perShare = num(row.perShare);
  if (quantity != null && savedQty != null && quantity !== savedQty && perShare != null) {
    return quantity * perShare;
  }
  return num(row.yearly);
}

function perShareYearly(raw, dividendPerShare) {
  const qty = num(raw.quantity);
  if (qty == null || qty <= 0) return null;
  const own = num(raw.dividendPerShare ?? raw.dividend_per_share);
  const mapped = dividendPerShare
    ? num(dividendPerShare[bareSymbol(raw.symbol)] ?? dividendPerShare[raw.symbol])
    : null;
  const rate = own != null && own >= 0 ? own : mapped;
  if (rate == null || rate < 0) return null;
  return qty * rate;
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
 * A saved yearly amount is shown as-is. A missing save falls back to shares times
 * dividend per share, then to yield times value. The verb is a review step, not a trade.
 */
export function buildBookFacts({
  book = 'shares',
  rows = [],
  cap = T.SINGLE_STOCK_OK,
  dividendYields = {},
  dividends = {},
  dividendPerShare = {},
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
    const quantity = kind === 'fund' ? null : num(raw.quantity);
    const rawAverage = kind === 'fund' ? null : num(raw.average ?? raw.averagePrice ?? raw.average_price);
    const invested = kind === 'fund'
      ? num(raw.invested ?? raw.averagePrice)
      : (() => {
        if (rawAverage != null && quantity != null) return quantity * rawAverage;
        const pnl = num(raw.pnl);
        return pnl != null ? value - pnl : null;
      })();
    const averagePrice = kind === 'fund'
      ? null
      : (rawAverage != null
        ? rawAverage
        : (invested != null && quantity != null && quantity > 0 ? invested / quantity : null));
    const pnlField = num(raw.pnl);
    const pnl = pnlField != null ? pnlField : (invested != null ? value - invested : null);
    const dayRupees = kind === 'fund' ? null : num(raw.dayChange ?? raw.day_change);
    const yieldRatio = kind === 'fund' ? null : yieldFor(raw, dividendYields);
    const saved = kind === 'fund' ? null : savedYearly(raw, dividends);
    const fromShares = kind === 'fund' ? null : perShareYearly(raw, dividendPerShare);
    const fromYield = yieldRatio != null ? value * yieldRatio : null;
    priced.push({
      id: kind === 'share' && raw.exchange ? [symbol, raw.exchange, raw.isin || ''].join('|') : id,
      exchange: kind === 'share' ? raw.exchange || '' : '',
      isin: kind === 'share' ? raw.isin || '' : '',
      symbol: kind === 'fund' ? '' : symbol,
      name: String(raw.name || '').trim(),
      kind,
      category: kind === 'fund' ? String(raw.category || '').trim() : '',
      xirr: kind === 'fund' ? num(raw.xirr) : null,
      quantity,
      averagePrice,
      value,
      invested,
      pnl,
      dayRupees,
      dividendYield: yieldRatio,
      dividendRupees: saved != null ? saved : (fromShares != null ? fromShares : fromYield),
      dividendBasis: saved != null || fromShares != null ? "Per-share estimate" : fromYield != null ? "Provider yield estimate" : null,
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
