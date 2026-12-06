import { toneFor } from './shape.js';
import { ASSESS_THRESHOLDS as T } from './thresholds.js';

function closes(bars) {
  return bars.map((b) => Number(b.close));
}

function sma(values, len, at = values.length - 1) {
  if (at + 1 < len) return null;
  let sum = 0;
  for (let i = at - len + 1; i <= at; i += 1) sum += values[i];
  return sum / len;
}

function wilderRsi(values, len = T.trend.rsi_len) {
  if (values.length <= len) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= len; i += 1) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / len;
  let avgLoss = loss / len;
  for (let i = len + 1; i < values.length; i += 1) {
    const d = values[i] - values[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (len - 1) + g) / len;
    avgLoss = (avgLoss * (len - 1) + l) / len;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function atr(bars, len = 14) {
  if (bars.length <= len) return null;
  const trs = [];
  for (let i = 1; i < bars.length; i += 1) {
    const high = Number(bars[i].high);
    const low = Number(bars[i].low);
    const prev = Number(bars[i - 1].close);
    trs.push(Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev)));
  }
  let atrVal = trs.slice(0, len).reduce((a, b) => a + b, 0) / len;
  for (let i = len; i < trs.length; i += 1) {
    atrVal = (atrVal * (len - 1) + trs[i]) / len;
  }
  return atrVal;
}

function windowReturn(bars, months) {
  const days = Math.round(months * 21);
  if (bars.length <= days) return null;
  const last = Number(bars[bars.length - 1].close);
  const prev = Number(bars[bars.length - 1 - days].close);
  if (!(prev > 0)) return null;
  return ((last - prev) / prev) * 100;
}

/**
 * @param {import('./providers/types.js').PriceBar[]} bars
 * @param {import('./providers/types.js').PriceBar[]} indexBars
 * @param {{ rsiOverride?: number, distHighOverride?: number }} [opts]
 */
export function assessTrend(bars, indexBars = [], opts = {}) {
  if (!Array.isArray(bars) || bars.length < 220) {
    return {
      kind: 'trend',
      state: 'error',
      verdict: null,
      tone: 'neutral',
      headline: "Couldn't load",
      reasons: ['Need at least 220 daily bars'],
      confidence: 'low',
      asOf: bars?.[bars.length - 1]?.date || null,
      source: 'prices',
      detail: {},
    };
  }

  const px = closes(bars);
  const last = px.length - 1;
  const close = px[last];
  const sma50 = sma(px, T.trend.sma_fast, last);
  const sma200 = sma(px, T.trend.sma_slow, last);
  const sma200Prev = sma(px, T.trend.sma_slow, last - 20);
  const slope200 = sma200 != null && sma200Prev != null && sma200Prev !== 0
    ? (sma200 - sma200Prev) / sma200Prev
    : 0;

  const rsi14 = opts.rsiOverride != null ? opts.rsiOverride : wilderRsi(px, T.trend.rsi_len);
  const atrVal = atr(bars, 14);
  const atrPct = atrVal != null && close ? (atrVal / close) * 100 : null;

  const yearBars = bars.slice(-252);
  const high52 = Math.max(...yearBars.map((b) => Number(b.high ?? b.close)));
  const distHigh = opts.distHighOverride != null
    ? opts.distHighOverride
    : high52 > 0 ? ((high52 - close) / high52) * 100 : null;

  const stockRet = windowReturn(bars, T.trend.rs_months);
  const indexRet = windowReturn(indexBars || [], T.trend.rs_months);
  const relStrength = stockRet != null && indexRet != null ? stockRet - indexRet : null;

  let verdict = 'sideways';
  if (close > sma50 && sma50 > sma200 && slope200 > 0) verdict = 'uptrend';
  else if (close < sma50 && sma50 < sma200 && slope200 < 0) verdict = 'downtrend';

  const intoStrength = (rsi14 != null && rsi14 >= T.trend.rsi_hot)
    || (distHigh != null && distHigh <= T.trend.near_high_pct);
  const weak = (rsi14 != null && rsi14 <= T.trend.rsi_cold) || verdict === 'downtrend';
  const highVol = atrPct != null && atrPct >= T.trend.vol_high_atr_pct;

  const reasons = [];
  if (sma50 != null && sma200 != null) {
    if (close > sma50 && sma50 > sma200) {
      reasons.push(`Above ${T.trend.sma_fast} and ${T.trend.sma_slow}-day averages`);
    } else if (close < sma50 && sma50 < sma200) {
      reasons.push(`Below ${T.trend.sma_fast} and ${T.trend.sma_slow}-day averages`);
    } else reasons.push('Mixed moving averages');
  }
  if (relStrength != null && reasons.length < 2) {
    const sign = relStrength >= 0 ? '+' : '';
    reasons.push(`6m return ${sign}${relStrength.toFixed(1)}% vs NIFTY`);
  }

  const spark = bars.slice(-Math.round(T.trend.rs_months * 21)).map((b) => Number(b.close));

  return {
    kind: 'trend',
    state: 'ready',
    verdict,
    tone: toneFor(verdict),
    headline: `${verdict[0].toUpperCase()}${verdict.slice(1)}`.slice(0, 40),
    reasons: reasons.slice(0, 2).map((r) => r.slice(0, 60)),
    confidence: bars.length >= 250 ? 'high' : 'medium',
    asOf: bars[bars.length - 1].date,
    source: 'yahoo',
    detail: {
      sma50,
      sma200,
      slope200,
      rsi14,
      atrPct,
      distHigh,
      relStrength,
      intoStrength,
      weak,
      highVol,
      spark,
      close,
    },
  };
}
