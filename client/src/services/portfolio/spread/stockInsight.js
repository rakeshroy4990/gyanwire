/**
 * Stock insight contract + pure helpers for the spread detail view.
 * Missing values are always null — never invent numbers.
 */

export function upsidePct(price, target) {
  if (price == null || target == null || price === '' || target === '') return null;
  const p = Number(price);
  const t = Number(target);
  if (!Number.isFinite(p) || !Number.isFinite(t) || p <= 0) return null;
  return ((t - p) / p) * 100;
}

export function ratingSplit({ buy, hold, sell } = {}) {
  const b = Number(buy);
  const h = Number(hold);
  const s = Number(sell);
  if (![b, h, s].every((n) => Number.isFinite(n) && n >= 0)) return null;
  const total = b + h + s;
  if (!(total > 0)) return null;
  return {
    buyPct: (b / total) * 100,
    holdPct: (h / total) * 100,
    sellPct: (s / total) * 100,
  };
}

export function consensusLabel(split) {
  if (!split || typeof split !== 'object') return null;
  const entries = [
    ['Mostly Buy', Number(split.buyPct)],
    ['Mostly Hold', Number(split.holdPct)],
    ['Mostly Sell', Number(split.sellPct)],
  ].filter(([, pct]) => Number.isFinite(pct));
  if (!entries.length) return null;
  entries.sort((a, b) => b[1] - a[1]);
  const [topLabel, topPct] = entries[0];
  const secondPct = entries[1]?.[1];
  if (secondPct != null && Math.abs(topPct - secondPct) <= 10) return 'Mixed';
  return topLabel;
}

function asNumberOrNull(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function asStringOrNull(value) {
  const text = value == null ? '' : String(value).trim();
  return text || null;
}

function ratingCount(ratings, names) {
  if (!Array.isArray(ratings)) return null;
  let total = 0;
  let found = false;
  for (const row of ratings) {
    const name = String(row?.name || '').trim().toLowerCase();
    if (!names.some((wanted) => name === wanted || name.includes(wanted))) continue;
    const n = asNumberOrNull(row?.value);
    if (n == null) continue;
    found = true;
    total += n;
  }
  return found ? total : null;
}

function emptyAnalyst() {
  return {
    buy: null,
    hold: null,
    sell: null,
    totalAnalysts: null,
    targetMeanInr: null,
    targetLowInr: null,
    targetHighInr: null,
    source: null,
    asOf: null,
  };
}

function emptySectorGrowth() {
  return {
    metricLabel: null,
    periodLabel: null,
    valuePct: null,
    benchmarkPct: null,
    benchmarkLabel: null,
    source: null,
    asOf: null,
  };
}

/**
 * Maps provider / API raw payload into the UI contract. Never throws.
 */
export function normalizeInsight(raw, symbol) {
  const ticker = asStringOrNull(symbol) || asStringOrNull(raw?.symbol) || '';
  try {
    const data = raw && typeof raw === 'object' ? raw : {};
    const ratings = data.ratings || data.analyst?.ratings || [];
    const buy = data.analyst?.buy != null
      ? asNumberOrNull(data.analyst.buy)
      : ratingCount(ratings, ['buy', 'outperform', 'overweight']);
    const hold = data.analyst?.hold != null
      ? asNumberOrNull(data.analyst.hold)
      : ratingCount(ratings, ['hold', 'neutral', 'equal']);
    const sell = data.analyst?.sell != null
      ? asNumberOrNull(data.analyst.sell)
      : ratingCount(ratings, ['sell', 'underperform', 'underweight']);

    let totalAnalysts = asNumberOrNull(data.analyst?.totalAnalysts ?? data.analysts ?? data.totalAnalysts);
    if (totalAnalysts == null && [buy, hold, sell].some((n) => n != null)) {
      totalAnalysts = (buy || 0) + (hold || 0) + (sell || 0);
      if (!(totalAnalysts > 0)) totalAnalysts = null;
    }

    const priceValue = asNumberOrNull(
      data.price?.value ?? data.price ?? data.lastPrice ?? data.ltp,
    );
    const priceAsOf = asStringOrNull(data.price?.asOf ?? data.priceAsOf ?? data.asOf);

    const analyst = {
      buy,
      hold,
      sell,
      totalAnalysts,
      targetMeanInr: asNumberOrNull(
        data.analyst?.targetMeanInr ?? data.target ?? data.targetMeanInr,
      ),
      targetLowInr: asNumberOrNull(
        data.analyst?.targetLowInr ?? data.low ?? data.targetLowInr,
      ),
      targetHighInr: asNumberOrNull(
        data.analyst?.targetHighInr ?? data.high ?? data.targetHighInr,
      ),
      source: asStringOrNull(data.analyst?.source ?? data.source) || (
        (buy != null || hold != null || sell != null || data.target)
          ? 'Moneycontrol / Tickertape'
          : null
      ),
      asOf: asStringOrNull(data.analyst?.asOf ?? data.analystAsOf),
    };

    const sg = data.sectorGrowth && typeof data.sectorGrowth === 'object' ? data.sectorGrowth : {};
    const sectorGrowth = {
      metricLabel: asStringOrNull(sg.metricLabel),
      periodLabel: asStringOrNull(sg.periodLabel),
      valuePct: asNumberOrNull(sg.valuePct),
      benchmarkPct: asNumberOrNull(sg.benchmarkPct),
      benchmarkLabel: asStringOrNull(sg.benchmarkLabel),
      source: asStringOrNull(sg.source),
      asOf: asStringOrNull(sg.asOf),
    };

    return {
      symbol: ticker.toUpperCase(),
      name: asStringOrNull(data.name) || ticker.toUpperCase(),
      sector: asStringOrNull(data.sector),
      price: { value: priceValue, asOf: priceAsOf },
      analyst: Object.values(analyst).every((v) => v == null) ? emptyAnalyst() : analyst,
      sectorGrowth: Object.values(sectorGrowth).every((v) => v == null)
        ? emptySectorGrowth()
        : sectorGrowth,
      degraded: Boolean(data.degraded),
    };
  } catch {
    return {
      symbol: ticker.toUpperCase(),
      name: ticker.toUpperCase(),
      sector: null,
      price: { value: null, asOf: null },
      analyst: emptyAnalyst(),
      sectorGrowth: emptySectorGrowth(),
      degraded: true,
    };
  }
}

export function formatInsightInr(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n);
}

export function formatInsightPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toFixed(1)}%`;
}

/** Last daily close from the chart proxy. Null when the series is empty. */
export function priceFromBars(bars) {
  if (!Array.isArray(bars) || !bars.length) return null;
  const last = bars[bars.length - 1];
  const value = Number(last?.close);
  if (!Number.isFinite(value) || value <= 0) return null;
  const asOf = last?.date == null ? null : String(last.date).trim() || null;
  return { value, asOf };
}

export function hasSectorGrowth(growth) {
  if (!growth || typeof growth !== 'object') return false;
  if (growth.valuePct != null && growth.valuePct !== '') return true;
  if (growth.benchmarkPct != null && growth.benchmarkPct !== '') return true;
  return Boolean(asStringOrNull(growth.metricLabel));
}

export function sourceLine(source, asOf) {
  const src = asStringOrNull(source);
  if (!src) return null;
  const date = asStringOrNull(asOf);
  return date ? `Source: ${src} · as of ${date}` : `Source: ${src}`;
}
