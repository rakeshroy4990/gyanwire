import { formatPricePlain, formatPriceRange } from './deepAnalysisPlan.js';
import { analystBriefAsOf, analystPriceZones } from './deepAnalysisZones.js';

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

function formatPctFromToday(value) {
  if (value == null || !Number.isFinite(value)) return '';
  const amount = Math.round(value * 10) / 10;
  const abs = Math.abs(amount).toFixed(1);
  if (amount < 0) return `−${abs}%`;
  if (amount > 0) return `+${abs}%`;
  return '0.0%';
}

function figuresFrom(zones) {
  const rows = [
    { label: 'Low', figure: zones.figures.low },
    { label: 'Median', figure: zones.figures.median },
    { label: 'Mean', figure: zones.figures.mean },
    { label: 'High', figure: zones.figures.high },
  ];
  return rows
    .filter((row) => row.figure?.value != null)
    .map((row) => ({
      label: row.label,
      value: formatPricePlain(row.figure.value),
      pctFromToday: row.figure.pctFromToday,
      pctLabel: formatPctFromToday(row.figure.pctFromToday),
    }));
}

function rangeLabel(band) {
  if (!band || !(band.high > 0)) return '';
  return formatPriceRange(band.low, band.high);
}

function sellingLabel(zones) {
  const mean = zones.figures?.mean?.value;
  if (!(mean > 0)) return '';
  return `Above ${formatPricePlain(mean)}`;
}

function rankFromState(state) {
  if (state === 'ADD') return 'Buying';
  if (state === 'HOLD') return 'Hold';
  if (state === 'REVIEW') return 'Review';
  if (state === 'RECHECK') return 'Recheck';
  if (state === 'ABOVE_ALL') return 'Above all analyst targets';
  return null;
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
 * Bands come from dated analyst targets and the Task 6 zone table.
 */
export const analystTargetAsOf = analystBriefAsOf;

function emptyView(ticker, status, message, extra = {}) {
  return {
    status,
    symbol: ticker,
    rank: null,
    buying: '',
    holding: '',
    selling: '',
    figures: [],
    consensus: '',
    analysts: '',
    priceLabel: '',
    message,
    ...extra,
  };
}

export function analystTargetView({
  symbol,
  brief,
  price,
  loading,
  error,
  asOf = null,
  overCap = false,
} = {}) {
  const ticker = textOf(symbol).toUpperCase();
  if (loading) {
    return emptyView(ticker, 'loading', `Reading published analyst targets for ${ticker}…`);
  }
  if (error) {
    return emptyView(ticker, 'error', String(error));
  }
  const briefSymbol = textOf(brief?.symbol).toUpperCase();
  if (briefSymbol && ticker && briefSymbol !== ticker) {
    return emptyView(ticker, 'unavailable', `Analyst targets were not published for ${ticker}.`);
  }
  // Use the same strict price parser as the forecast engine. Providers may
  // return zero or placeholders such as "N/A"; those are not analyst targets.
  const zones = analystPriceZones({ brief, price, asOf, overCap });
  const hasLevel = ['mean', 'median', 'low', 'high'].some(key => zones.reference[key] != null);
  if (!hasLevel) {
    const reason = {
      identity_unavailable: 'Research provider could not verify this listing.',
      provider_unavailable: 'Research provider unavailable. Retry.',
      no_targets: 'No verified targets returned.',
    }[brief?.researchStatus];
    return emptyView(ticker, 'unavailable', reason || `No usable analyst target data was received for ${ticker}.`);
  }
  if (!analystTargetAsOf(brief)) {
    return emptyView(
      ticker,
      'unavailable',
      `Target values were received for ${ticker}, but have no date. A current analyst consensus cannot be verified.`,
      { asOf: null, statusLabel: 'Date not available' },
    );
  }
  const amount = numberOf(price);
  const targetAsOf = zones.reference.asOf;
  const historyLabel = {
    stale: 'Stale', future: 'Future date', low_coverage: 'Limited coverage', invalid: 'Invalid values',
  }[zones.reference.reason] || 'Dated';
  const bandsOn = zones.bands != null;
  const rank = overCap || !bandsOn || amount == null || !(amount > 0)
    ? null
    : rankFromState(zones.state);
  return {
    status: 'ready',
    symbol: ticker,
    rank: rank === 'Buying' && overCap ? null : rank,
    buying: overCap || !bandsOn ? '' : rangeLabel(zones.add),
    holding: bandsOn ? rangeLabel(zones.hold) : '',
    selling: bandsOn ? sellingLabel(zones) : '',
    figures: figuresFrom(zones),
    consensus: textOf(brief?.consensus),
    analysts: textOf(brief?.analysts),
    priceLabel: amount != null && amount > 0 ? formatPricePlain(amount) : '',
    asOf: targetAsOf,
    statusLabel: historyLabel,
    historicalOnly: !zones.reference.eligible,
    zoneLabel: zones.label,
    message: '',
  };
}
