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

function analystAnchor(brief) {
  const median = numberOf(brief?.median);
  if (median != null && median > 0) return median;
  const mean = numberOf(brief?.target);
  return mean != null && mean > 0 ? mean : null;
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

function fallForecast(price, analystLow) {
  if (analystLow >= price) return 0;
  return ((price - analystLow) / price) * 100;
}

/**
 * 1-year per-stock forecast from published analyst targets only.
 */
function isoDate(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function forecastAsOf(brief) {
  if (!brief || typeof brief !== 'object') return null;
  const noteDates = Array.isArray(brief.notes) ? brief.notes.map((note) => note?.date) : [];
  const callDates = Array.isArray(brief.calls) ? brief.calls.map((call) => call?.date) : [];
  const dates = [brief.asOf, brief.as_of, brief.date, brief.updatedAt, ...noteDates, ...callDates]
    .map(isoDate)
    .filter(Boolean)
    .sort();
  return dates.length ? dates[dates.length - 1] : null;
}

export function stockForecastView({
  symbol,
  brief,
  price,
  plan,
  rsi,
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

  const anchor = analystAnchor(brief);
  if (anchor == null) {
    return emptyView(
      ticker,
      'unavailable',
      `A 1-year forecast is unavailable for ${ticker} because analyst targets were not published.`,
    );
  }
  if (!forecastAsOf(brief)) {
    return emptyView(
      ticker,
      'unavailable',
      `A 1-year forecast is unavailable for ${ticker} because the analyst targets have no date.`,
    );
  }

  const risePct = riseForecast(amount, anchor);
  const heat = numberOf(rsi);
  const sellingPressure = heat != null && heat < 30;
  let fallPct = null;
  let fallLabel = '';
  let fallNote = '';

  if (sellingPressure) {
    const analystLow = numberOf(brief?.low);
    if (analystLow == null || !(analystLow > 0)) {
      fallNote = 'Selling pressure is on, but a fall forecast is unavailable because the analyst low target was not published.';
    } else {
      fallPct = fallForecast(amount, analystLow);
      fallLabel = `If selling continues: −${Math.abs(fallPct).toFixed(1)}%`;
    }
  }

  return {
    status: 'ready',
    symbol: ticker,
    heading: `1-year forecast for ${ticker}`,
    riseLabel: formatSignedPct(risePct),
    fallLabel,
    fallNote,
    note: NOTE,
    message: '',
    risePct,
    fallPct,
    asOf: forecastAsOf(brief),
    asOfToday: isoDate(asOf),
  };
}
