import { evaluateAnalystTargets } from './deepAnalysisZones.js';

const NOTE = 'Based on analyst 1-year targets. Informational only. Not investment advice.';

function numberOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/,/g, '').replace(/[^\d.-]/g, '');
  if (!/\d/.test(cleaned)) return null;
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? amount : null;
}

function textOf(value) {
  if (value == null) return '';
  return String(value).trim();
}

function formatSignedPct(value) {
  const amount = Math.round(Number(value) * 10) / 10;
  const abs = Math.abs(amount).toFixed(1);
  return amount < 0 ? `−${abs}%` : `+${abs}%`;
}

function emptyView(symbol, status, message) {
  return {
    status,
    symbol,
    heading: symbol ? `1-year forecast for ${symbol}` : '1-year forecast',
    riseLabel: '',
    fallLabel: '',
    fallNote: '',
    note: '',
    message,
    risePct: null,
    fallPct: null,
  };
}

function riseForecast(price, anchor) {
  return ((anchor / price) - 1) * 100;
}

export function stockForecastView({
  symbol,
  brief,
  price,
  plan,
  loading,
  error,
  asOf = null,
} = {}) {
  const ticker = textOf(symbol).toUpperCase();
  if (loading) {
    return emptyView(ticker, 'loading', `Reading the 1-year forecast for ${ticker}…`);
  }
  if (error) {
    return emptyView(ticker, 'error', String(error));
  }

  const briefSymbol = textOf(brief?.symbol).toUpperCase();
  if (briefSymbol && ticker && briefSymbol !== ticker) {
    return emptyView(
      ticker,
      'unavailable',
      `A 1-year forecast is unavailable for ${ticker} because analyst targets were not published.`,
    );
  }

  const planSymbol = textOf(plan?.symbol).toUpperCase();
  if (planSymbol && ticker && planSymbol !== ticker) {
    return emptyView(
      ticker,
      'unavailable',
      `A 1-year forecast is unavailable for ${ticker} because analyst targets were not published.`,
    );
  }

  const amount = numberOf(price);
  if (amount == null || !(amount > 0)) {
    return emptyView(
      ticker,
      'unavailable',
      `A 1-year forecast is unavailable for ${ticker} because today’s share price is missing.`,
    );
  }

  const reference = evaluateAnalystTargets({ brief, asOf });
  if (!reference.eligible) {
    const reason = {
      missing_target: 'analyst targets were not published',
      undated: 'the analyst targets have no date',
      stale: 'the analyst targets are stale',
      future: 'the analyst targets are dated in the future',
      low_coverage: 'fewer than three analysts are represented',
      invalid: 'the analyst target values are invalid',
    }[reference.reason];
    return emptyView(ticker, 'unavailable', `A 1-year forecast is unavailable for ${ticker} because ${reason}.`);
  }
  const risePct = riseForecast(amount, reference.anchor);
  return {
    status: 'ready',
    symbol: ticker,
    heading: `1-year forecast for ${ticker}`,
    riseLabel: formatSignedPct(risePct),
    fallLabel: '',
    fallNote: '',
    note: NOTE,
    message: '',
    risePct,
    fallPct: null,
    asOf: reference.asOf,
    method: reference.method,
  };
}
