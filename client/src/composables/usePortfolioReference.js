import { ref } from 'vue';
import { idbPut, STORE_PORTFOLIO } from '../services/indexedDb.js';
import { applyQuotes, loadPortfolioReference, quotesToFetch, rememberDividends } from '../services/portfolio/reference.js';
import { fetchDividendQuote } from '../services/stockQuote.service.js';

const reference = ref(null);
let pending = null;
let filling = null;

function todayIso(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** One cached reference for every share-market page. */
export function usePortfolioReference() {
  async function load() {
    if (!pending) {
      pending = loadPortfolioReference()
        .then((data) => {
          reference.value = data;
          return data;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  }

  async function persist(next) {
    reference.value = next;
    try {
      await idbPut(STORE_PORTFOLIO, next);
    } catch {
      // This session still uses the saved dividends.
    }
    return next;
  }

  async function fillQuotes(holdings) {
    if (!reference.value) {
      try {
        await load();
      } catch {
        return null;
      }
    }
    const current = reference.value;
    if (!current) return null;
    const todo = quotesToFetch(current, holdings);
    if (!todo.length) {
      const saved = rememberDividends(current, holdings);
      if (saved === current) return current;
      return persist(saved);
    }
    if (filling) return filling;
    filling = (async () => {
      const quotes = [];
      for (const symbol of todo.slice(0, 40)) {
        try {
          const data = await fetchDividendQuote(symbol);
          quotes.push({
            symbol,
            name: data?.name || '',
            dividendYield: data?.dividendYield ?? null,
            dividendPerShare: data?.dividendPerShare ?? null,
            exDividendDate: data?.exDividendDate ?? null,
            lastDividendDate: data?.lastDividendDate ?? null,
            lastDividendAmount: data?.lastDividendAmount ?? null,
          });
        } catch {
          // Leave the symbol unquoted so the next visit tries again.
        }
      }
      const base = quotes.length
        ? applyQuotes(reference.value || current, quotes, Date.now(), todayIso())
        : (reference.value || current);
      const returned = new Set(quotes.map((quote) => String(quote.symbol || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '')));
      const settled = (holdings || []).filter((item) => {
        const symbol = String(typeof item === 'string' ? item : item?.symbol || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
        if (!symbol) return false;
        return returned.has(symbol) || !todo.includes(symbol);
      });
      const saved = rememberDividends(base, settled);
      if (saved === current && !quotes.length) return reference.value;
      return persist(saved);
    })().finally(() => {
      filling = null;
    });
    return filling;
  }

  if (!reference.value) load();

  return { reference, load, fillQuotes };
}
