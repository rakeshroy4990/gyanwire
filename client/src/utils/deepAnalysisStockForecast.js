import { evaluateAnalystTargets } from './deepAnalysisZones.js';
import { extremeTrend } from './deepAnalysisHistoricalOutlook.js';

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
  const evidence = {
    analystReason: reference.reason, targetSource: reference.source,
    targetPrice: reference.anchor, referencePrice: amount,
    analystCount: reference.analystCount, targetLow: reference.low, targetHigh: reference.high,
    separateMedian: reference.separateMedian, separateMedianSource: reference.separateMedianSource,
    asOf: reference.asOf, method: reference.method,
  };
  if (!reference.eligible) {
    const reason = {
      missing_target: 'analyst targets were not published',
      undated: 'the analyst targets have no date',
      stale: 'the analyst targets are stale',
      future: 'the analyst targets are dated in the future',
      low_coverage: 'fewer than three analysts are represented',
      invalid: 'the analyst target values are invalid',
    }[reference.reason];
    return { ...emptyView(ticker, 'unavailable', `A 1-year forecast is unavailable for ${ticker} because ${reason}.`), ...evidence };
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
    ...evidence,
    dateBasis: (brief?.asOf ?? brief?.as_of ?? brief?.date) != null ? 'consensus' : 'relatedResearch',
    method: reference.method,
  };
}


/** One headline only. An eligible analyst target takes priority; otherwise
 * use the independently validated conditional price-trend projection.
 * Never turn a missing forecast into a neutral percentage. */
export function trendForecastSuppressed(view) {
  return view?.historical?.symbol === view?.symbol && Boolean(view?.historical?.trendSuppressed || extremeTrend(view?.historical?.trend?.pct));
}

export function analystForecastReason(view) {
  if (view?.status === 'loading') return 'Checking analyst targets';
  if (view?.status === 'error') return 'Analyst research request failed';
  return ({
    missing_target: 'No published analyst target received',
    undated: 'Analyst target publication date missing',
    stale: 'Analyst target older than 90 days',
    future: 'Analyst target dated in the future',
    low_coverage: 'Fewer than three analysts or count unavailable',
    invalid: 'Invalid or inconsistent targets',
  })[view?.analystReason] || 'No eligible analyst forecast';
}

export function historicalTrendHeadline(view) {
  if (!view) return null;
  const history = view.historical;
  const trend = history?.trend;
  if (trendForecastSuppressed(view) || history?.symbol !== view.symbol || !Number.isFinite(trend?.pct)
      || !Number.isFinite(trend?.projectedPrice) || !(trend.projectedPrice > 0)
      || !Number.isFinite(trend?.currentPrice) || !(trend.currentPrice > 0)) return null;
  return {
    pct: trend.pct,
    label: formatSignedPct(trend.pct),
    basis: 'Trend-only projection · low confidence',
    description: 'If the past-year price trend continues; not an analyst target.',
    projectedPrice: new Intl.NumberFormat('en-IN', {
      style: 'currency', currency: 'INR', maximumFractionDigits: 2,
    }).format(trend.projectedPrice),
  };
}

export function stockForecastHeadline(view) {
  if (!view) return null;
  if (view.status === 'ready' && Number.isFinite(view.risePct)) {
    return {
      pct: view.risePct,
      label: formatSignedPct(view.risePct),
      basis: view.dateBasis === 'consensus' ? 'Analyst consensus' : 'Indicative analyst comparison',
      description: view.dateBasis === 'consensus'
        ? 'Based on published analyst targets.'
        : 'Aggregate target publication date unconfirmed.',
    };
  }
  const trend = historicalTrendHeadline(view);
  return trend ? { ...trend, description: trend.description + ' ' + analystForecastReason(view) + '.' } : null;
}
