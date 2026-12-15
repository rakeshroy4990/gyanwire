import { ref } from 'vue';
import { idbPut, STORE_PORTFOLIO } from '../services/indexedDb.js';
import {
  applyQuotes,
  dividendPayloadFrom,
  loadPortfolioReference,
  mergeDividendPayload,
  quotesReturnedFor,
  quotesToFetch,
  rememberDividends,
} from '../services/portfolio/reference.js';
import { fetchPortfolioDividends, savePortfolioDividends } from '../services/portfolioDividends.service.js';
import { fetchDividendQuote } from '../services/stockQuote.service.js';

const reference = ref(null);
let pending = null;
let filling = null;
let queuedHoldings = null;
let activeBroker = '';

/** Keep under the quote rate bucket; leave headroom for other /api/stocks calls. */
const QUOTE_BATCH = 15;
const QUOTE_GAP_MS = 300;
const MAX_BATCHES = 8;

function todayIso(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function bareSymbol(value) {
  return String(value || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function holdingQuantity(item) {
  const qty = Number(typeof item === 'string' ? NaN : item?.quantity);
  return Number.isFinite(qty) && qty > 0 ? qty : null;
}

function normalizeHoldings(holdings) {
  const out = [];
  const seen = new Set();
  for (const item of holdings || []) {
    const symbol = bareSymbol(typeof item === 'string' ? item : (item?.symbol || item?.tradingsymbol));
    if (!symbol || seen.has(symbol)) continue;
    const quantity = holdingQuantity(item);
    if (quantity == null) continue;
    seen.add(symbol);
    out.push({ symbol, quantity });
  }
  return out;
}

function quoteRow(symbol, data) {
  return {
    symbol,
    name: data?.name || '',
    dividendYield: data?.dividendYield ?? null,
    dividendPerShare: data?.dividendPerShare ?? null,
    exDividendDate: data?.exDividendDate ?? null,
    lastDividendDate: data?.lastDividendDate ?? null,
    lastDividendAmount: data?.lastDividendAmount ?? null,
  };
}

function mergeSuccessfulQuotes(baseReference, holdings, todo, quotes, complete) {
  if (!quotes.length) return baseReference;
  const base = applyQuotes(baseReference, quotes, Date.now(), todayIso());
  const returned = new Set(quotes.map((quote) => bareSymbol(quote?.symbol)));
  const settled = (holdings || []).filter((item) => {
    const symbol = bareSymbol(item?.symbol);
    if (!symbol) return false;
    if (!complete) return returned.has(symbol);
    return returned.has(symbol) || !todo.includes(symbol);
  });
  const refreshed = [...returned];
  return rememberDividends(base, settled, refreshed);
}

async function fetchBatch(batch) {
  const quotes = [];
  let stoppedForLimit = false;
  for (let i = 0; i < batch.length; i += 1) {
    const symbol = batch[i];
    try {
      if (i > 0) await sleep(QUOTE_GAP_MS);
      const data = await fetchDividendQuote(symbol);
      quotes.push(quoteRow(symbol, data));
    } catch (err) {
      if (Number(err?.status) === 429) {
        stoppedForLimit = true;
        break;
      }
    }
  }
  return { quotes, stoppedForLimit };
}

async function runFill(holdings) {
  const current = reference.value;
  if (!current) return null;
  const book = normalizeHoldings(holdings);
  if (!book.length) return current;

  let last = current;
  for (let round = 0; round < MAX_BATCHES; round += 1) {
    const todo = quotesToFetch(last, book);
    if (!todo.length) {
      const saved = rememberDividends(last, book);
      if (saved === last) return last;
      return persist(saved);
    }

    const batch = todo.slice(0, QUOTE_BATCH);
    const { quotes, stoppedForLimit } = await fetchBatch(batch);
    if (!quotes.length) return last;

    const complete = !stoppedForLimit && quotesReturnedFor(batch, quotes);
    const saved = mergeSuccessfulQuotes(last, book, todo, quotes, complete);
    last = await persist(saved);

    if (stoppedForLimit) return last;
    if (!complete) return last;
  }
  return last;
}

async function persist(next) {
  reference.value = next;
  try {
    await idbPut(STORE_PORTFOLIO, next);
  } catch {
    // This session still uses the saved dividends.
  }
  if (activeBroker) {
    try {
      await savePortfolioDividends(activeBroker, dividendPayloadFrom(next));
    } catch {
      // IndexedDB still holds this calculation for the session.
    }
  }
  return next;
}

async function pullServer(broker) {
  if (!broker) return;
  try {
    const remote = await fetchPortfolioDividends(broker);
    const merged = mergeDividendPayload(reference.value, remote);
    if (merged === reference.value) return;
    reference.value = merged;
    try {
      await idbPut(STORE_PORTFOLIO, merged);
    } catch {
      // Memory still has the server copy for this page.
    }
  } catch {
    // Stay on IndexedDB / empty until quotes fill.
  }
}

/** One cached reference for every share-market page. */
export function usePortfolioReference() {
  async function load(broker = '') {
    if (broker) activeBroker = String(broker).trim().toLowerCase();
    if (!pending) {
      pending = loadPortfolioReference()
        .then(async (data) => {
          reference.value = data;
          if (activeBroker) await pullServer(activeBroker);
          return reference.value;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  }

  async function fillQuotes(holdings, broker = '') {
    if (broker) activeBroker = String(broker).trim().toLowerCase();
    if (!reference.value) {
      try {
        await load(activeBroker);
      } catch {
        return null;
      }
    } else if (activeBroker) {
      await pullServer(activeBroker);
    }
    if (!reference.value) return null;

    if (filling) {
      queuedHoldings = holdings;
      return filling;
    }

    filling = (async () => {
      let active = holdings;
      let last = reference.value;
      try {
        while (active) {
          queuedHoldings = null;
          last = await runFill(active);
          active = queuedHoldings;
        }
        return last;
      } finally {
        const next = queuedHoldings;
        queuedHoldings = null;
        filling = null;
        if (next) filling = fillQuotes(next, activeBroker);
      }
    })();
    return filling;
  }

  if (!reference.value) load();

  return { reference, load, fillQuotes };
}
