import { idbGet, idbPut, STORE_PORTFOLIO } from '../indexedDb.js';

export const REFERENCE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function referenceIsStale(savedAt, now = Date.now()) {
  if (savedAt == null || savedAt === '') return true;
  const stamp = Number(savedAt);
  if (!Number.isFinite(stamp)) return true;
  return now - stamp >= REFERENCE_MAX_AGE_MS;
}

/**
 * IndexedDB-first reference cache. Sector names still come from the bundled NSE map.
 * Beta, dividend yield, and events are used only when a cached row has them — never invented.
 * A week-old cache is still marked stale, but quotes are fetched only when a saved dividend's quantity or per-share rate no longer matches.
 */
export async function loadPortfolioReference({
  now = Date.now(),
  read = (key) => idbGet(STORE_PORTFOLIO, key),
  write = (value) => idbPut(STORE_PORTFOLIO, value),
} = {}) {
  let cached = null;
  try {
    cached = await read('reference');
  } catch {
    cached = null;
  }
  const next = {
    key: 'reference',
    savedAt: cached?.savedAt || '',
    sectors: cached?.sectors && typeof cached.sectors === 'object' ? cached.sectors : {},
    betas: cached?.betas && typeof cached.betas === 'object' ? cached.betas : {},
    dividendYields: cached?.dividendYields && typeof cached.dividendYields === 'object' ? cached.dividendYields : {},
    dividendPerShare: cached?.dividendPerShare && typeof cached.dividendPerShare === 'object' ? cached.dividendPerShare : {},
    dividends: cached?.dividends && typeof cached.dividends === 'object' ? cached.dividends : {},
    names: cached?.names && typeof cached.names === 'object' ? cached.names : {},
    lastDividends: cached?.lastDividends && typeof cached.lastDividends === 'object' ? cached.lastDividends : {},
    events: Array.isArray(cached?.events) ? cached.events : [],
    quoted: cached?.quoted && typeof cached.quoted === 'object' ? cached.quoted : {},
  };
  if (!cached) {
    next.savedAt = now;
    try {
      await write(next);
    } catch {
      // The summary still runs from the bundled sector map.
    }
  }
  return next;
}

function bareSymbol(value) {
  return String(value || '').trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
}

function holdingsFrom(holdings) {
  const out = [];
  const seen = new Set();
  for (const item of holdings || []) {
    const symbol = bareSymbol(typeof item === 'string' ? item : item?.symbol);
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    let quantity = null;
    if (item && typeof item === 'object') {
      const qty = Number(item.quantity);
      if (Number.isFinite(qty) && qty > 0) quantity = qty;
    }
    out.push({ symbol, quantity });
  }
  return out;
}

function knownPerShare(reference, symbol) {
  const raw = reference?.dividendPerShare?.[symbol];
  if (raw == null || raw === '' || !Number.isFinite(Number(raw)) || Number(raw) <= 0) return null;
  return Number(raw);
}

/**
 * Symbols that still need a quote.
 * A saved dividend is reused while the holding's quantity and dividend per share match.
 * Only a mismatch is sent, and a week-old cache does not by itself quote the book again.
 */
export function quotesToFetch(reference, holdings) {
  const saved = reference?.dividends || {};
  const quoted = reference?.quoted || {};
  const todo = [];
  for (const holding of holdingsFrom(holdings)) {
    const prev = saved[holding.symbol];
    const rate = knownPerShare(reference, holding.symbol);
    if (!prev || prev.perShare == null || prev.quantity == null) {
      const canSaveLocally = holding.quantity != null && (rate != null || quoted[holding.symbol]);
      if (!canSaveLocally) todo.push(holding.symbol);
      continue;
    }
    const qtyMismatch = holding.quantity != null && Number(prev.quantity) !== holding.quantity;
    const shareMismatch = rate != null && Number(prev.perShare) !== rate;
    if (qtyMismatch || shareMismatch) todo.push(holding.symbol);
  }
  return todo;
}

/**
 * Persist quantity × dividend per share for the stocks currently invested.
 * A quoted stock with no dividend on file is saved as zero so the next visit does not ask again.
 */
export function rememberDividends(reference, holdings) {
  const dividends = { ...(reference?.dividends || {}) };
  const quoted = reference?.quoted || {};
  let changed = false;
  for (const holding of holdingsFrom(holdings)) {
    if (holding.quantity == null) continue;
    const rate = knownPerShare(reference, holding.symbol);
    if (rate == null && !quoted[holding.symbol]) continue;
    const perShare = rate == null ? 0 : rate;
    const row = {
      quantity: holding.quantity,
      perShare,
      yearly: holding.quantity * perShare,
    };
    const prev = dividends[holding.symbol];
    if (
      prev
      && Number(prev.quantity) === row.quantity
      && Number(prev.perShare) === row.perShare
      && Number(prev.yearly) === row.yearly
    ) continue;
    dividends[holding.symbol] = row;
    changed = true;
  }
  if (!changed) return reference;
  return { ...(reference || {}), dividends };
}

/**
 * Merge quote rows into the reference cache.
 * A past ex-date is not an event. An empty quote leaves a stored dividend in place.
 * `today` is YYYY-MM-DD.
 */
export function applyQuotes(reference, quotes, now = Date.now(), today = '') {
  const dividendYields = { ...(reference?.dividendYields || {}) };
  const dividendPerShare = { ...(reference?.dividendPerShare || {}) };
  const names = { ...(reference?.names || {}) };
  const lastDividends = { ...(reference?.lastDividends || {}) };
  const incoming = new Set((quotes || []).map((quote) => bareSymbol(quote?.symbol)).filter(Boolean));
  const events = (reference?.events || []).filter((event) => {
    if (event?.kind !== 'ex-dividend') return true;
    return !incoming.has(bareSymbol(event.symbol));
  });
  const quoted = { ...(reference?.quoted || {}) };
  for (const quote of quotes || []) {
    const symbol = bareSymbol(quote?.symbol);
    if (!symbol) continue;
    quoted[symbol] = true;
    if (quote?.dividendYield != null && quote.dividendYield !== '' && Number.isFinite(Number(quote.dividendYield))) {
      dividendYields[symbol] = Number(quote.dividendYield);
    }
    if (quote?.dividendPerShare != null && quote.dividendPerShare !== '' && Number(quote.dividendPerShare) > 0) {
      dividendPerShare[symbol] = Number(quote.dividendPerShare);
    }
    const company = String(quote?.name || '').trim();
    if (company && company.toUpperCase() !== symbol) names[symbol] = company;
    const paidOn = String(quote?.lastDividendDate || '');
    const paid = Number(quote?.lastDividendAmount);
    if (/^\d{4}-\d{2}-\d{2}$/.test(paidOn) && Number.isFinite(paid) && paid > 0) {
      lastDividends[symbol] = { date: paidOn, amount: paid };
    } else {
      delete lastDividends[symbol];
    }
    const date = String(quote?.exDividendDate || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && (!today || date >= today)) {
      events.push({ symbol, kind: 'ex-dividend', date, label: 'Ex-dividend' });
    }
  }
  return {
    key: 'reference',
    savedAt: now,
    sectors: reference?.sectors && typeof reference.sectors === 'object' ? reference.sectors : {},
    betas: reference?.betas && typeof reference.betas === 'object' ? reference.betas : {},
    dividendYields,
    dividendPerShare,
    dividends: reference?.dividends && typeof reference.dividends === 'object' ? reference.dividends : {},
    names,
    lastDividends,
    events,
    quoted,
  };
}
