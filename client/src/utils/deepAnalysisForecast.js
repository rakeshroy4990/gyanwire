import { summarizePortfolioHoldings } from './deepAnalysisHoldings.js';

function numberOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const amount = Number(value.replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(amount) && value.trim() !== '' ? amount : null;
}

function forecastPrice(brief) {
  const median = numberOf(brief?.median);
  if (median != null && median > 0) return median;
  const mean = numberOf(brief?.target);
  return mean != null && mean > 0 ? mean : null;
}

/**
 * 1-year portfolio forecast from published median targets, or the mean when no median exists.
 * Holdings without a target stay at today’s value so the current total still matches the book.
 */
export function portfolioForecast({ holdings, briefsBySymbol } = {}) {
  const summary = summarizePortfolioHoldings(holdings || []);
  const rows = Object.values(summary.bySymbol || {});
  let forecastValue = 0;
  let coveredValue = 0;
  let coveredCount = 0;

  for (const row of rows) {
    const target = forecastPrice(briefsBySymbol?.[row.symbol]);
    if (target != null && row.quantity > 0) {
      forecastValue += row.quantity * target;
      coveredValue += row.value;
      coveredCount += 1;
    } else {
      forecastValue += row.value;
    }
  }

  const currentValue = summary.totalValue;
  return {
    ready: coveredCount > 0 && currentValue > 0,
    currentValue,
    forecastValue: Math.round(forecastValue),
    changePct: currentValue > 0 ? ((forecastValue / currentValue) - 1) * 100 : null,
    coveredCount,
    totalCount: rows.length,
    coveredWeightPct: currentValue > 0 ? (coveredValue / currentValue) * 100 : 0,
  };
}
