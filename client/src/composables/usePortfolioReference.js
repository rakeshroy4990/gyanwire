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
let fillCall = 0;
let retryTimer = null;
let retriesLeft = 0;
let latestHoldings = null;
let localWrites = 0;
let savesInFlight = 0;
/** Symbols that needed a fresh quote and did not get one; asked again even after a local row matches. */
const owedQuotes = new Set();

/** Keep under the quote rate bucket; leave headroom for other /api/stocks calls. */
const QUOTE_BATCH = 15;
const QUOTE_GAP_MS = 300;
const MAX_BATCHES = 8;
/** The server quote bucket refills over one minute. */
const RETRY_AFTER_MS = 61_000;
const MAX_RETRIES = 3;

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

function hasSavedRow(ref, symbol) {
  const row = ref?.dividends?.[symbol];
  return Boolean(row && row.perShare != null && row.quantity != null);
}

function owedMap() {
  return Object.fromEntries([...owedQuotes].map((symbol) => [symbol, true]));
}

function restoreOwed(ref) {
  owedQuotes.clear();
  const owed = ref?.owedQuotes;
  if (!owed || typeof owed !== 'object') return;
  for (const symbol of Object.keys(owed)) {
    const bare = bareSymbol(symbol);
    if (bare) owedQuotes.add(bare);
  }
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

/** `unfinished` means some symbols still need a quote after a failed quote, the rate limit, or the batch cap. */
async function runFill(holdings) {
  const current = reference.value;
  if (!current) return { last: null, unfinished: false };
  const book = normalizeHoldings(holdings);
  if (!book.length) return { last: current, unfinished: false };
  const inBook = new Set(book.map((item) => item.symbol));
  // Owed only covers held stocks with no saved row; a quantity change alone never earns a fresh quote.
  const settleOwed = (ref) => {
    for (const symbol of [...owedQuotes]) {
      if (!inBook.has(symbol) || hasSavedRow(ref, symbol)) owedQuotes.delete(symbol);
    }
  };
  const wanted = (ref) => {
    settleOwed(ref);
    return [...new Set([...quotesToFetch(ref, book), ...owedQuotes])];
  };

  let last = current;
  // Rescale changed quantities and drop sold stocks before quoting, so no write in between carries the old book.
  const rebooked = rememberDividends(current, book);
  if (rebooked !== current) last = await persist(rebooked);

  // Every symbol is asked once per fill, so a reply that cannot settle its row does not hold up later batches.
  const asked = new Set();
  const returned = new Set();
  for (let round = 0; round < MAX_BATCHES; round += 1) {
    const todo = wanted(last).filter((symbol) => !asked.has(symbol));
    if (!todo.length) break;

    const batch = todo.slice(0, QUOTE_BATCH);
    const { quotes, stoppedForLimit } = await fetchBatch(batch);
    for (const symbol of batch) asked.add(symbol);
    for (const quote of quotes) {
      const symbol = bareSymbol(quote?.symbol);
      returned.add(symbol);
      owedQuotes.delete(symbol);
    }

    if (quotes.length) {
      const complete = !stoppedForLimit && quotesReturnedFor(batch, quotes);
      const saved = mergeSuccessfulQuotes(last, book, todo, quotes, complete);
      last = await persist(saved);
    }

    if (stoppedForLimit) break;
  }

  // A changed quantity is saved as the new quantity times the last known per-share.
  const missed = wanted(last).filter((symbol) => !returned.has(symbol));
  for (const symbol of missed) owedQuotes.add(symbol);
  const saved = rememberDividends(last, book);
  settleOwed(saved);
  last = await persist(saved);
  return { last, unfinished: owedQuotes.size > 0 };
}

async function persist(next) {
  localWrites += 1;
  savesInFlight += 1;
  const stored = { ...next, owedQuotes: owedMap() };
  reference.value = stored;
  try {
    try {
      await idbPut(STORE_PORTFOLIO, stored);
    } catch {
      // This session still uses the saved dividends.
    }
    if (activeBroker) {
      try {
        await savePortfolioDividends(activeBroker, dividendPayloadFrom(stored));
      } catch {
        // IndexedDB still holds this calculation for the session.
      }
    }
  } finally {
    savesInFlight -= 1;
  }
  return stored;
}

async function pullServer(broker) {
  if (!broker) return;
  const writesBefore = localWrites;
  // The server may answer before a PUT that is already on its way lands.
  const savingAtStart = savesInFlight > 0;
  try {
    const remote = await fetchPortfolioDividends(broker);
    // A fill saved newer rows (and sent them to the server) while this read was in flight.
    if (savingAtStart || localWrites !== writesBefore) return;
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
      const writesBefore = localWrites;
      pending = loadPortfolioReference()
        .then(async (data) => {
          if (!reference.value || localWrites === writesBefore) {
            reference.value = data;
            restoreOwed(data);
          }
          if (activeBroker) await pullServer(activeBroker);
          return reference.value;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryTimer = null;
    if (retriesLeft <= 0 || !latestHoldings) return;
    retriesLeft -= 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      startFill(latestHoldings, activeBroker);
    }, RETRY_AFTER_MS);
  }

  async function startFill(holdings, broker) {
    if (broker) activeBroker = String(broker).trim().toLowerCase();
    const call = ++fillCall;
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
    // A newer book arrived while this call waited on the server; let that one fill.
    if (call !== fillCall) return filling || reference.value;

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
          const result = await runFill(active);
          last = result.last;
          // A newer book may still be waiting on the server pull; it schedules its own retry.
          if (!queuedHoldings && result.unfinished && active === latestHoldings) scheduleRetry();
          active = queuedHoldings;
        }
        return last;
      } finally {
        const next = queuedHoldings;
        queuedHoldings = null;
        filling = null;
        if (next) startFill(next, activeBroker).catch(() => {});
      }
    })();
    return filling;
  }

  function fillQuotes(holdings, broker = '') {
    clearTimeout(retryTimer);
    retryTimer = null;
    retriesLeft = MAX_RETRIES;
    latestHoldings = holdings;
    return startFill(holdings, broker);
  }

  if (!reference.value) load();

  return { reference, load, fillQuotes };
}
