const NOTE = 'Based on analyst 1-year targets, lightly adjusted for growth & ranking. Informational only. Not investment advice.';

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

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function checkScore(plan, id) {
  const check = (plan?.healthChecks || []).find((row) => row?.id === id);
  if (!check || check.hasData === false || check.score == null) return null;
  return numberOf(check.score);
}

function blendScore(plan) {
  const scores = [
    checkScore(plan, 'growth'),
    checkScore(plan, 'recentGrowth'),
    checkScore(plan, 'profitability'),
    numberOf(plan?.overallRating?.score),
  ].filter((score) => score != null);
  if (!scores.length) return 50;
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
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

function riseForecast(price, anchor, blend) {
  const analystRisePct = ((anchor / price) - 1) * 100;
  const tiltPoints = clamp(((blend - 50) / 50) * 4, -4, 4);
  const rawRisePct = analystRisePct + tiltPoints;
  const rawPrice = price * (1 + rawRisePct / 100);
  const forecastPrice = clamp(rawPrice, anchor * 0.96, anchor * 1.04);
  return ((forecastPrice / price) - 1) * 100;
}

function fallForecast(price, analystLow, safetyScore) {
  if (analystLow >= price) return 0;
  const analystFallPct = ((price - analystLow) / price) * 100;
  const fallTilt = clamp(((50 - safetyScore) / 50) * 4, -4, 4);
  const rawFallPct = Math.max(0, analystFallPct + fallTilt);
  const rawFallPrice = price * (1 - rawFallPct / 100);
  let forecastFallPrice = clamp(rawFallPrice, analystLow * 0.96, analystLow * 1.04);
  forecastFallPrice = Math.min(forecastFallPrice, price);
  return ((price - forecastFallPrice) / price) * 100;
}

/**
 * 1-year per-stock forecast anchored to published analyst targets,
 * with a small Stock Plan growth and ranking nudge.
 */
export function stockForecastView({
  symbol,
  brief,
  price,
  plan,
  rsi,
  loading,
  error,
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

  const risePct = riseForecast(amount, anchor, blendScore(plan));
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
      const safety = checkScore(plan, 'safety');
      fallPct = fallForecast(amount, analystLow, safety == null ? 50 : safety);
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
  };
}
