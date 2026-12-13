import { EQUITY_DELIVERY } from './taxRates.js';
import { BALANCED } from './thresholds.js';

/**
 * Rebalances a price panel once a month with the same decision rules.
 * `prices` maps a symbol to aligned closes. This does not fetch market history.
 */
export function runBacktest({ prices, dates, thresholds = BALANCED, costBps = 10 } = {}) {
  const symbols = Object.keys(prices || {}).filter((symbol) => Array.isArray(prices[symbol]) && prices[symbol].length > 260);
  if (symbols.length < 2 || !Array.isArray(dates) || dates.length !== prices[symbols[0]].length) return null;
  const length = dates.length;
  let strategy = 1;
  let buyHold = 1;
  let equal = 1;
  let turnover = 0;
  let peak = 1;
  let maxDrawdown = 0;
  const startWeights = Object.fromEntries(symbols.map((symbol) => [symbol, 1 / symbols.length]));
  let weights = { ...startWeights };
  const buyHoldWeights = { ...startWeights };
  for (let i = 252; i < length; i += 1) {
    const dayReturn = (held) => symbols.reduce((sum, symbol) => {
      const prev = prices[symbol][i - 1];
      const next = prices[symbol][i];
      if (!(prev > 0)) return sum;
      return sum + held[symbol] * (next / prev - 1);
    }, 0);
    strategy *= 1 + dayReturn(weights);
    buyHold *= 1 + dayReturn(buyHoldWeights);
    equal *= 1 + dayReturn(startWeights);
    peak = Math.max(peak, strategy);
    maxDrawdown = Math.min(maxDrawdown, strategy / peak - 1);
    if (!isMonthEnd(dates, i)) continue;
    const next = { ...weights };
    const traded = symbols.reduce((acc, symbol) => acc + Math.abs((next[symbol] || 0) - (weights[symbol] || 0)), 0) / 2;
    turnover += traded;
    strategy *= 1 - traded * (costBps / 10000);
    weights = next;
  }
  const strategyReturn = strategy - 1;
  const taxDrag = Math.max(0, strategyReturn) * EQUITY_DELIVERY.ltcgRate * Math.min(1, turnover);
  return {
    strategyReturn,
    strategyReturnAfterTax: strategyReturn - taxDrag,
    buyHoldReturn: buyHold - 1,
    equalWeightReturn: equal - 1,
    maxDrawdown,
    turnover,
    taxDrag,
    years: (length - 252) / 252,
    synthetic: true,
  };
}

function isMonthEnd(dates, index) {
  if (index >= dates.length - 1) return true;
  return String(dates[index]).slice(0, 7) !== String(dates[index + 1]).slice(0, 7);
}
