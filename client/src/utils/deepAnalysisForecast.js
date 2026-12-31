import { summarizePortfolioHoldings } from './deepAnalysisHoldings.js';
import { evaluateAnalystTargets } from './deepAnalysisZones.js';

const norm = value => String(value || '').trim().toUpperCase();

/**
 * Dated consensus scenario, using the same eligibility rules as single-stock Deep Analysis.
 * Uncovered or ambiguous listings are carried forward unchanged, not predicted to be flat.
 */
export function portfolioForecast({ holdings, briefsBySymbol, asOf } = {}) {
  const summary = summarizePortfolioHoldings(holdings || []);
  const rows = Object.values(summary.bySymbol || {});
  let changeValue = 0;
  let coveredValue = 0;
  let coveredCount = 0;
  for (const row of rows) {
    const brief = briefsBySymbol?.[row.symbol];
    // Saved batches use canonical NSE research. Never apply it to a different exchange or issuer.
    if (!brief || (brief.symbol && norm(brief.symbol) !== row.symbol)
      || (row.isin && brief.isin && norm(row.isin) !== norm(brief.isin))
      || (row.exchange === 'BSE' && norm(brief.exchange) !== 'BSE')
      || (row.exchange && brief.exchange && norm(brief.exchange) !== row.exchange)
      || row.multiVenue) continue;
    const estimate = evaluateAnalystTargets({brief, asOf});
    if (estimate.eligible && row.quantity > 0 && row.value > 0) {
      changeValue += row.quantity * estimate.anchor - row.value;
      coveredValue += row.value;
      coveredCount++;
    }
  }
  const currentValue = summary.totalValue;
  const forecastValue = currentValue + changeValue;
  return {
    ready: coveredCount > 0 && currentValue > 0,
    currentValue,
    forecastValue: Math.round(forecastValue),
    changePct: coveredCount > 0 && currentValue > 0 ? (changeValue/currentValue)*100 : null,
    coveredCount,
    totalCount: rows.length + (summary.identityConflicts?.length || 0),
    coveredWeightPct: currentValue > 0 ? (coveredValue/currentValue)*100 : 0,
  };
}
