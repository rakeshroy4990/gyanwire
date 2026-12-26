import { formatPricePlain } from './deepAnalysisPlan.js';
import { analystRanges } from './mcpView.js';

function numberOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const amount = Number(value.replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(amount) && value.trim() !== '' ? amount : null;
}

function textOf(value) {
  if (value == null) return '';
  return String(value).trim();
}

function nearlySameTarget(mean, median) {
  if (mean == null || median == null) return false;
  const gap = Math.abs(mean - median);
  const base = Math.min(mean, median);
  return gap <= Math.max(1, base * 0.005);
}

function consensusTargets(target, median) {
  const mean = numberOf(target);
  const middle = numberOf(median);
  if (nearlySameTarget(mean, middle)) {
    const sellAt = mean != null && middle != null ? Math.max(mean, middle) : (mean ?? middle);
    return { target: sellAt, median: null };
  }
  return { target, median };
}

function rankFromPrice(price, target, median) {
  const collapsed = consensusTargets(target, median);
  const mean = numberOf(collapsed.target);
  const middle = numberOf(collapsed.median);
  const lower = mean != null && middle != null ? Math.min(mean, middle) : (middle ?? mean);
  if (lower == null) return null;
  const amount = numberOf(price);
  if (amount == null || !(amount > 0)) return null;
  const upper = mean != null && middle != null && middle !== mean ? Math.max(mean, middle) : null;
  if (amount <= lower) return 'Buying';
  if (upper != null && amount <= upper) return 'Hold';
  return 'Selling';
}

function figuresFrom(brief) {
  const rows = [
    { label: 'Low', value: numberOf(brief?.low) },
    { label: 'Mean', value: numberOf(brief?.target) },
    { label: 'Median', value: numberOf(brief?.median) },
    { label: 'High', value: numberOf(brief?.high) },
  ];
  return rows
    .filter((row) => row.value != null)
    .map((row) => ({ label: row.label, value: formatPricePlain(row.value) }));
}

/**
 * Today's share price from the stock plan, only when that plan is for this symbol.
 * A previous plan must not rank the newly selected stock.
 */
export function planSharePrice(plan, symbol) {
  const ticker = textOf(symbol).toUpperCase();
  const planSymbol = textOf(plan?.symbol).toUpperCase();
  if (!ticker || !planSymbol || planSymbol !== ticker) return null;
  return plan?.position?.currentPrice ?? null;
}

/**
 * View model for the Deep Analysis analyst-target card.
 * Rank uses today's share price against the same mean/median boundaries as analystRanges.
 */
export function analystTargetView({ symbol, brief, price, loading, error } = {}) {
  const ticker = textOf(symbol).toUpperCase();
  if (loading) {
    return {
      status: 'loading',
      symbol: ticker,
      rank: null,
      buying: '',
      holding: '',
      selling: '',
      figures: [],
      consensus: '',
      analysts: '',
      priceLabel: '',
      message: `Reading published analyst targets for ${ticker}…`,
    };
  }
  if (error) {
    return {
      status: 'error',
      symbol: ticker,
      rank: null,
      buying: '',
      holding: '',
      selling: '',
      figures: [],
      consensus: '',
      analysts: '',
      priceLabel: '',
      message: String(error),
    };
  }
  const briefSymbol = textOf(brief?.symbol).toUpperCase();
  if (briefSymbol && ticker && briefSymbol !== ticker) {
    return {
      status: 'unavailable',
      symbol: ticker,
      rank: null,
      buying: '',
      holding: '',
      selling: '',
      figures: [],
      consensus: '',
      analysts: '',
      priceLabel: '',
      message: `Analyst targets were not published for ${ticker}.`,
    };
  }
  const collapsed = consensusTargets(brief?.target, brief?.median);
  const ranges = analystRanges({
    target: collapsed.target,
    low: brief?.low,
    median: collapsed.median,
  });
  if (!ranges) {
    return {
      status: 'unavailable',
      symbol: ticker,
      rank: null,
      buying: '',
      holding: '',
      selling: '',
      figures: [],
      consensus: '',
      analysts: '',
      priceLabel: '',
      message: `Analyst targets were not published for ${ticker}.`,
    };
  }
  const amount = numberOf(price);
  return {
    status: 'ready',
    symbol: ticker,
    rank: rankFromPrice(price, brief?.target, brief?.median),
    buying: ranges.buying,
    holding: ranges.holding,
    selling: ranges.selling,
    figures: figuresFrom(brief),
    consensus: textOf(brief?.consensus),
    analysts: textOf(brief?.analysts),
    priceLabel: amount != null && amount > 0 ? formatPricePlain(amount) : '',
    message: '',
  };
}
