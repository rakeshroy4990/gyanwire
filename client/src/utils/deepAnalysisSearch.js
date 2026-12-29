import { matchPortfolioHolding, normalizeSearchSymbol } from './deepAnalysisHoldings.js';

/**
 * Turns a Deep Analysis search box value into a holding, a unique NSE match,
 * a pick list, or the typed ticker fallback.
 */
export async function resolveDeepAnalysisSearch({ query, portfolioSummary, resolveSymbols }) {
  const raw = String(query || '').trim();
  const ticker = normalizeSearchSymbol(raw);
  try {
    const resolved = typeof resolveSymbols === 'function' ? await resolveSymbols(raw) : null;
    const matches = Array.isArray(resolved?.matches) ? resolved.matches : [];
    if (resolved?.unique && matches.length === 1 && matches[0]?.symbol) {
      return {
        kind: 'unique',
        symbol: matches[0].symbol,
        companyName: matches[0].companyName || matches[0].symbol,
        matches,
      };
    }
    if (matches.length) {
      return {
        kind: 'pick',
        symbol: '',
        companyName: '',
        matches,
      };
    }
  } catch (err) {
    if (err?.status === 401 || err?.status === 403 || err?.status === 400) throw err;
    // Resolve outages fall through to the typed ticker.
  }

  if (portfolioSummary?.identityConflicts?.includes(ticker)) {
    return { kind: 'conflict', symbol: ticker };
  }
  const holding = matchPortfolioHolding(portfolioSummary, raw);
  if (holding?.symbol) {
    return {
      kind: 'holding',
      symbol: holding.symbol,
      companyName: holding.name || holding.symbol,
      matches: [],
    };
  }

  return {
    kind: 'ticker',
    symbol: normalizeSearchSymbol(raw),
    companyName: '',
    matches: [],
  };
}
