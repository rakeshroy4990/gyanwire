export function trendState(closes) {
  if (!Array.isArray(closes) || closes.length < 200) return null;
  const price = closes[closes.length - 1];
  const sma50 = average(closes.slice(-50));
  const sma200 = average(closes.slice(-200));
  const momentum = closes.length >= 252
    ? closes[closes.length - 22] / closes[closes.length - 252] - 1
    : null;
  if (price > sma50 && sma50 > sma200 && (momentum == null || momentum > 0)) return 'uptrend';
  if (price > sma200 && price < sma50) return 'pullback-in-uptrend';
  if (price < sma50 && price < sma200) return 'downtrend';
  return 'range';
}

export function atr(closes, period = 14) {
  if (!Array.isArray(closes) || closes.length < period + 1) return null;
  const ranges = [];
  for (let i = closes.length - period; i < closes.length; i += 1) {
    ranges.push(Math.abs(closes[i] - closes[i - 1]));
  }
  return average(ranges);
}

export function atrPercent(closes, period = 14) {
  const width = atr(closes, period);
  const price = closes?.[closes.length - 1];
  if (width == null || !(price > 0)) return null;
  return width / price;
}

export function drawdownFromHigh(closes, window = 252) {
  if (!Array.isArray(closes) || closes.length < 2) return null;
  const slice = closes.slice(-window);
  const high = Math.max(...slice);
  const price = slice[slice.length - 1];
  if (!(high > 0)) return null;
  return (price - high) / high;
}

export function priceVsAverage(closes, period) {
  if (!Array.isArray(closes) || closes.length < period) return null;
  const price = closes[closes.length - 1];
  const line = average(closes.slice(-period));
  if (!(line > 0)) return null;
  return price / line - 1;
}

export function relativeStrength(stockCloses, benchCloses, days = 126) {
  if (!Array.isArray(stockCloses) || !Array.isArray(benchCloses)) return null;
  if (stockCloses.length <= days || benchCloses.length <= days) return null;
  const stock = stockCloses[stockCloses.length - 1] / stockCloses[stockCloses.length - 1 - days] - 1;
  const bench = benchCloses[benchCloses.length - 1] / benchCloses[benchCloses.length - 1 - days] - 1;
  return stock - bench;
}

export function chandelierStop(closes, atrMultiple = 3, period = 14) {
  const width = atr(closes, period);
  if (width == null || closes.length < 22) return null;
  const high = Math.max(...closes.slice(-22));
  return high - atrMultiple * width;
}

export function nearestSupport(closes) {
  if (!Array.isArray(closes) || closes.length < 5) return null;
  return Math.min(...closes.slice(-20));
}

export function annualisedVol(dailyReturns) {
  if (!Array.isArray(dailyReturns) || dailyReturns.length < 2) return null;
  const mean = average(dailyReturns);
  const variance = dailyReturns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (dailyReturns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252);
}

export function returnsFromCloses(closes) {
  if (!Array.isArray(closes) || closes.length < 2) return [];
  const out = [];
  for (let i = 1; i < closes.length; i += 1) {
    if (closes[i - 1] > 0) out.push(closes[i] / closes[i - 1] - 1);
  }
  return out;
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
