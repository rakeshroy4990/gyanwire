/**
 * N-year returns from adjusted prices, same-window index comparison, and the Sharpe label.
 * Missing history or a missing index stays null and is shown as "Not available".
 */

/** Same lookback the price window uses: N * 365 days. */
const LOOKBACK_DAYS_PER_YEAR = 365;
const TRADING_DAYS_PER_YEAR = 252;

/** Risk-free rate already used by sharpeVsRf65: (return - 0.065) / volatility. */
export const SHARPE_RISK_FREE_RATE_PCT = 6.5;

function num(value) {
  if (value == null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDate(value) {
  const text = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const ms = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(ms) ? { text, ms } : null;
}

function spanDays(startDate, endDate) {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (!start || !end || end.ms <= start.ms) return null;
  return (end.ms - start.ms) / 86400000;
}

export function windowCoversYears(startDate, endDate, yearsRequested) {
  const years = num(yearsRequested);
  const span = spanDays(startDate, endDate);
  if (span == null || years == null || years < 1) return false;
  return span >= years * LOOKBACK_DAYS_PER_YEAR;
}

export function annualizedReturnPct({ firstAdjClose, lastAdjClose, tradingDays } = {}) {
  const first = num(firstAdjClose);
  const last = num(lastAdjClose);
  const days = num(tradingDays);
  if (!(first > 0) || !(last > 0) || !(days > 0)) return null;
  const years = days / TRADING_DAYS_PER_YEAR;
  if (!(years > 0)) return null;
  const pct = (Math.pow(last / first, 1 / years) - 1) * 100;
  return Number.isFinite(pct) ? pct : null;
}

export function requestedWindowReturn({
  yearsRequested,
  firstAdjClose,
  lastAdjClose,
  startDate,
  endDate,
  tradingDays,
  reportedReturnPct,
} = {}) {
  if (!windowCoversYears(startDate, endDate, yearsRequested)) {
    return { available: false, returnPct: null };
  }
  const fromPrices = annualizedReturnPct({ firstAdjClose, lastAdjClose, tradingDays });
  if (fromPrices != null) {
    return { available: true, returnPct: fromPrices };
  }
  const first = num(firstAdjClose);
  const last = num(lastAdjClose);
  if (first != null || last != null) {
    return { available: false, returnPct: null };
  }
  const reported = num(reportedReturnPct);
  if (reported == null) return { available: false, returnPct: null };
  return { available: true, returnPct: reported };
}

/** Actual available-history growth is distinct from a requested N-year return. */
export function availableHistoryReturn({ firstAdjClose, lastAdjClose, startDate, endDate, tradingDays, reportedReturnPct } = {}) {
  const span = spanDays(startDate, endDate);
  if (!windowCoversYears(startDate, endDate, 1) || !(num(tradingDays) >= Math.max(200, Math.floor(span * 200 / LOOKBACK_DAYS_PER_YEAR)))) return null;
  const calculated = annualizedReturnPct({ firstAdjClose, lastAdjClose, tradingDays });
  if (calculated != null) return calculated;
  if (num(firstAdjClose) != null || num(lastAdjClose) != null) return null;
  // Only accept the explicitly named actual-history backend result.
  return num(reportedReturnPct);
}

function sameWindow(stockStart, stockEnd, otherStart, otherEnd, yearsRequested) {
  const stockFrom = parseDate(stockStart);
  const stockTo = parseDate(stockEnd);
  const otherFrom = parseDate(otherStart);
  const otherTo = parseDate(otherEnd);
  if (!stockFrom || !stockTo || !otherFrom || !otherTo) return false;
  if (stockFrom.text !== otherFrom.text || stockTo.text !== otherTo.text) return false;
  return windowCoversYears(stockStart, stockEnd, yearsRequested)
    && windowCoversYears(otherStart, otherEnd, yearsRequested);
}

function benchmarkSide({ label, returnPct, available }) {
  if (!available || returnPct == null) {
    return {
      available: false,
      returnPct: null,
      label,
      text: `${label}: Not available`,
    };
  }
  const signed = `${returnPct >= 0 ? '+' : ''}${returnPct.toFixed(1)}% a year`;
  return {
    available: true,
    returnPct,
    label,
    text: `${label}: ${signed} over the same window`,
  };
}

export function benchmarkComparison({
  yearsRequested,
  stockReturnPct,
  stockStart,
  stockEnd,
  niftyReturnPct,
  niftyStart,
  niftyEnd,
  sectorIndexReturnPct,
  sectorIndexLabel,
  sectorStart,
  sectorEnd,
} = {}) {
  const stockPct = num(stockReturnPct);
  const stockOk = stockPct != null && windowCoversYears(stockStart, stockEnd, yearsRequested);
  const niftyPct = num(niftyReturnPct);
  const niftyOk = niftyPct != null && sameWindow(stockStart, stockEnd, niftyStart, niftyEnd, yearsRequested);
  const sectorName = String(sectorIndexLabel || '').trim();
  const sectorPct = num(sectorIndexReturnPct);
  const sectorOk = Boolean(sectorName)
    && sectorPct != null
    && sameWindow(stockStart, stockEnd, sectorStart, sectorEnd, yearsRequested);

  return {
    stock: benchmarkSide({
      label: 'This stock',
      returnPct: stockPct,
      available: stockOk,
    }),
    nifty: benchmarkSide({
      label: 'Nifty 50',
      returnPct: niftyPct,
      available: niftyOk,
    }),
    sector: benchmarkSide({
      label: sectorName || 'Sector index',
      returnPct: sectorPct,
      available: sectorOk,
    }),
  };
}

export function sharpeLabel({
  sharpe,
  riskFreeRatePct,
  yearsRequested,
  startDate,
  endDate,
} = {}) {
  const value = num(sharpe);
  const rate = num(riskFreeRatePct);
  const years = num(yearsRequested);
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (value == null || rate == null || years == null || !start || !end) {
    return 'Not available';
  }
  if (!windowCoversYears(startDate, endDate, years)) return 'Not available';
  const yearWord = years === 1 ? 'year' : 'years';
  return `Sharpe ratio ${value.toFixed(2)}, using a ${rate}% risk-free rate over ${years} ${yearWord} (${start.text} to ${end.text})`;
}

export function comparisonSentence(comparison) {
  if (!comparison) return '';
  return [comparison.stock?.text, comparison.nifty?.text, comparison.sector?.text]
    .filter(Boolean)
    .join(' ');
}
