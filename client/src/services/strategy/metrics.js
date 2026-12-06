import { BALANCED } from './thresholds.js';

export function daysToExit(quantity, avgDailyVolume) {
  if (!(quantity > 0) || !(avgDailyVolume > 0)) return null;
  return quantity / (0.2 * avgDailyVolume);
}

export function correlationMatrix(seriesBySymbol) {
  const symbols = Object.keys(seriesBySymbol || {}).filter((symbol) => usableSeries(seriesBySymbol[symbol]));
  if (symbols.length < 2) return null;
  const length = Math.min(...symbols.map((symbol) => seriesBySymbol[symbol].length));
  const columns = symbols.map((symbol) => seriesBySymbol[symbol].slice(-length));
  const matrix = sampleCovariance(columns);
  const grid = {};
  symbols.forEach((left, i) => {
    grid[left] = {};
    symbols.forEach((right, j) => {
      const scale = Math.sqrt(matrix[i][i] * matrix[j][j]);
      grid[left][right] = scale > 0 ? matrix[i][j] / scale : null;
    });
  });
  return { symbols, grid };
}

export function positionWeight(position, portfolioValue) {
  const value = position?.value;
  if (value == null || !Number.isFinite(value) || !(portfolioValue > 0)) return null;
  return value / portfolioValue;
}

/** Shares to close a weight gap. Positive gap only. Null when price is missing. */
export function sharesForWeightGap(weight, cap, portfolioValue, price) {
  if (weight == null || cap == null || !(portfolioValue > 0) || !(price > 0)) return null;
  const gap = weight - cap;
  if (!(gap > 0)) return 0;
  return Math.round((gap * portfolioValue) / price);
}

/**
 * Marginal risk shares for names that have a return series.
 * Covariance uses the sample divisor (T − 1), then Σ = (1 − α) S + α v̄ I.
 * Names without a series are omitted. Shares of the names that remain sum to 1.
 */
export function riskShares(seriesBySymbol, weights, alpha = BALANCED.SHRINKAGE) {
  const symbols = Object.keys(weights || {}).filter((symbol) => usableSeries(seriesBySymbol?.[symbol]));
  if (!symbols.length) return {};
  const length = Math.min(...symbols.map((symbol) => seriesBySymbol[symbol].length));
  const aligned = symbols.filter((symbol) => seriesBySymbol[symbol].length >= length);
  const matrix = shrink(sampleCovariance(aligned.map((symbol) => seriesBySymbol[symbol].slice(-length))), alpha);
  const w = aligned.map((symbol) => weights[symbol]);
  const sigmaW = matrix.map((row) => row.reduce((sum, value, index) => sum + value * w[index], 0));
  const variance = w.reduce((sum, weight, index) => sum + weight * sigmaW[index], 0);
  if (!(variance > 0)) return {};
  const shares = {};
  aligned.forEach((symbol, index) => {
    shares[symbol] = (w[index] * sigmaW[index]) / variance;
  });
  return shares;
}

function usableSeries(series) {
  return Array.isArray(series) && series.length >= 2 && series.every((value) => Number.isFinite(value));
}

function sampleCovariance(columns) {
  const n = columns.length;
  const t = columns[0].length;
  const means = columns.map((column) => column.reduce((sum, value) => sum + value, 0) / t);
  const matrix = Array.from({ length: n }, () => Array(n).fill(0));
  const denom = t - 1;
  for (let i = 0; i < n; i += 1) {
    for (let j = i; j < n; j += 1) {
      let acc = 0;
      for (let k = 0; k < t; k += 1) {
        acc += (columns[i][k] - means[i]) * (columns[j][k] - means[j]);
      }
      const value = acc / denom;
      matrix[i][j] = value;
      matrix[j][i] = value;
    }
  }
  return matrix;
}

function shrink(sample, alpha) {
  const n = sample.length;
  let varianceSum = 0;
  for (let i = 0; i < n; i += 1) varianceSum += sample[i][i];
  const average = varianceSum / n;
  return sample.map((row, i) => row.map((value, j) => (
    (1 - alpha) * value + (i === j ? alpha * average : 0)
  )));
}
