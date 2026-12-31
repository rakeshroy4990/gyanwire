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
 * A week-old cache is still marked stale, but quotes are fetched only for a holding that has no saved dividend row.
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
    owedQuotes: cached?.owedQuotes && typeof cached.owedQuotes === 'object' ? cached.owedQuotes : {},
    totalYearly: Number.isFinite(Number(cached?.totalYearly)) ? Number(cached.totalYearly) : null,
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
    const symbol = bareSymbol(
      typeof item === 'string' ? item : (item?.symbol || item?.tradingsymbol),
    );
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

function positiveRate(raw) {
  if (raw == null || raw === '' || !Number.isFinite(Number(raw)) || Number(raw) <= 0) return null;
  return Number(raw);
}

function knownPerShare(reference, symbol) {
  const raw = reference?.dividendPerShare?.[symbol];
  if (raw === 0 || raw === '0') return 0;
  return positiveRate(raw) ?? positiveRate(reference?.dividends?.[symbol]?.perShare);
}

/** Sum of yearly dividends already saved for these symbols. Null when none are saved. */
export function savedDividendTotal(reference, symbols) {
  const saved = reference?.dividends;
  if (!saved || typeof saved !== 'object') return null;
  const keys = Array.isArray(symbols) ? symbols.map(bareSymbol).filter(Boolean) : Object.keys(saved);
  const seen = new Set();
  let total = 0;
  let found = false;
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const yearly = saved[key]?.yearly;
    if (yearly == null || yearly === '' || !Number.isFinite(Number(yearly))) continue;
    total += Number(yearly);
    found = true;
  }
  return found ? total : null;
}

function yearlyForHolding(reference, holding) {
  const row = reference?.dividends?.[holding.symbol];
  if (!row || typeof row !== 'object') return null;
  const savedQty = row.quantity == null || row.quantity === "" ? NaN : Number(row.quantity);
  const perShare = row.perShare == null || row.perShare === "" ? NaN : Number(row.perShare);
  if (
    holding.quantity != null
    && (!Number.isFinite(savedQty) || savedQty !== holding.quantity)
    && Number.isFinite(perShare)
  ) {
    return holding.quantity * perShare;
  }
  const yearly = row.yearly == null || row.yearly === "" ? NaN : Number(row.yearly);
  return Number.isFinite(yearly) ? yearly : null;
}

/**
 * Dividends / year for the open book.
 * Prefer saved yearly rows. If a saved quantity is stale, use the current
 * quantity times the saved per-share. If those are missing after a refresh,
 * fall back to quantity × dividend per share, then to value × yield, so the
 * strip is not blank while quote batches are still catching up.
 */
function dividendRowsForBook(reference, holdings) {
  return (holdings || []).flatMap(item => {
    const symbol = bareSymbol(typeof item === 'string' ? item : item?.symbol || item?.tradingsymbol);
    if (!symbol) return [];
    const quantity = Number(item?.quantity);
    const qty = Number.isFinite(quantity) && quantity > 0 ? quantity : null;
    const saved = yearlyForHolding(reference, { symbol, quantity: qty });
    const savedRate = reference?.dividends?.[symbol]?.perShare;
    const rate = savedRate != null && savedRate !== "" && Number.isFinite(Number(savedRate)) && Number(savedRate) >= 0 ? Number(savedRate) : knownPerShare(reference, symbol);
    const direct = Number(item?.value);
    const price = Number(item?.lastPrice ?? item?.price ?? item?.last);
    const value = direct > 0 ? direct : qty != null && price > 0 ? qty * price : null;
    const rawInvested = Number(item?.invested);
    const average = Number(item?.averagePrice ?? item?.average_price ?? item?.average);
    const invested = Number.isFinite(rawInvested) && rawInvested >= 0
      ? rawInvested
      : qty != null && Number.isFinite(average) && average > 0 ? qty * average : null;
    const rawYield = reference?.dividendYields?.[symbol];
    const ratio = rawYield == null || rawYield === '' ? null : Number(rawYield);
    const yearly = saved ?? (rate != null && qty != null ? rate * qty :
      value != null && ratio != null && Number.isFinite(ratio) && ratio >= 0 ? value * ratio : null);
    return [{symbol, name: item?.name || reference?.names?.[symbol] || '', quantity: qty,
      yearly, dividendPerShare: rate, value, invested}];
  });
}

export function bookDividendCoverage(reference, holdings = []) {
  const rows = dividendRowsForBook(reference, holdings);
  return {
    known: rows.filter(row => row.yearly != null).length,
    missing: rows.filter(row => row.yearly == null),
    noPayout: rows.filter(row => row.yearly === 0),
  };
}

export function bookDividendTotal(reference, holdings = []) {
  const known = dividendRowsForBook(reference, holdings).filter(row => row.yearly != null);
  if (known.length) return known.reduce((sum, row) => sum + row.yearly, 0);
  return null;
}

/** Merge a server-saved dividend book into the local reference cache. */
export function mergeDividendPayload(reference, payload) {
  if (!payload || typeof payload !== 'object') return reference;
  const incoming = payload.dividends && typeof payload.dividends === 'object' ? payload.dividends : {};
  const totalYearly = Number(payload.totalYearly);
  const hasRows = Object.keys(incoming).length > 0;
  const hasTotal = Number.isFinite(totalYearly) && totalYearly > 0;
  if (!hasRows && !hasTotal) return reference;
  return {
    ...(reference || { key: 'reference' }),
    dividends: { ...(reference?.dividends || {}), ...incoming },
    dividendPerShare: {
      ...(reference?.dividendPerShare || {}),
      ...(payload.dividendPerShare && typeof payload.dividendPerShare === 'object' ? payload.dividendPerShare : {}),
    },
    dividendYields: {
      ...(reference?.dividendYields || {}),
      ...(payload.dividendYields && typeof payload.dividendYields === 'object' ? payload.dividendYields : {}),
    },
    quoted: {
      ...(reference?.quoted || {}),
      ...(payload.quoted && typeof payload.quoted === 'object' ? payload.quoted : {}),
    },
    names: {
      ...(reference?.names || {}),
      ...(payload.names && typeof payload.names === 'object' ? payload.names : {}),
    },
    lastDividends: {
      ...(reference?.lastDividends || {}),
      ...(payload.lastDividends && typeof payload.lastDividends === 'object' ? payload.lastDividends : {}),
    },
    events: Array.isArray(payload.events) ? payload.events : (reference?.events || []),
    totalYearly: hasTotal ? totalYearly : (reference?.totalYearly ?? null),
  };
}

/** Body for PUT /api/portfolio/dividends — quantity × per share plus book total. */
export function dividendPayloadFrom(reference) {
  const dividends = reference?.dividends && typeof reference.dividends === 'object' ? reference.dividends : {};
  let totalYearly = 0;
  let found = false;
  for (const row of Object.values(dividends)) {
    const yearly = Number(row?.yearly);
    if (!Number.isFinite(yearly)) continue;
    totalYearly += yearly;
    found = true;
  }
  return {
    dividends,
    dividendPerShare: reference?.dividendPerShare || {},
    dividendYields: reference?.dividendYields || {},
    quoted: reference?.quoted || {},
    names: reference?.names || {},
    lastDividends: reference?.lastDividends || {},
    events: Array.isArray(reference?.events) ? reference.events : [],
    totalYearly: found ? totalYearly : (Number.isFinite(Number(reference?.totalYearly)) ? Number(reference.totalYearly) : 0),
  };
}

/** True when every requested symbol has a quote row back (including a zero or empty dividend). */
export function quotesReturnedFor(todo, quotes) {
  const needed = (todo || []).map(bareSymbol).filter(Boolean);
  if (!needed.length) return true;
  const got = new Set((quotes || []).map((quote) => bareSymbol(quote?.symbol)).filter(Boolean));
  return needed.every((symbol) => got.has(symbol));
}

/**
 * Drawer-ready estimate from the last saved yearly amounts.
 * Used on open so Dividends / year does not wait for the quote batch.
 */
export function savedDividendEstimate(reference, holdings = []) {
  const rows = dividendRowsForBook(reference, holdings);
  const known = rows.filter(row => row.yearly != null);
  const yearly = known.reduce((sum, row) => sum + row.yearly, 0);
  if (!known.length || yearly <= 0) return null;
  const missing = rows.filter(row => row.yearly == null);
  const payers = known.filter(row => row.yearly > 0).map(row => ({
    symbol: row.symbol, name: row.name, yearly: row.yearly,
    monthly: row.yearly / 12, dividendPerShare: row.dividendPerShare, share: row.yearly / yearly,
  })).sort((a,b) => b.yearly - a.yearly || a.symbol.localeCompare(b.symbol));
  return { yearly, monthly: yearly / 12, used: known.length, skipped: missing.length, missing, payers,
    invested: null, bookValue: null, yieldOnInvested: null, yieldOnValue: null };
}

/**
 * Symbols that still need a quote.
 * A saved dividend is reused for an unchanged or quantity-changed holding.
 * Only a stock with no saved dividend row is sent, and a week-old cache does not by itself quote the book again.
 */
export function quotesToFetch(reference, holdings) {
  const saved = reference?.dividends || {};
  const todo = [];
  for (const holding of holdingsFrom(holdings)) {
    const prev = saved[holding.symbol];
    const rate = knownPerShare(reference, holding.symbol);
    if (!prev || prev.perShare == null || prev.quantity == null) {
      const canSaveLocally = holding.quantity != null && (rate != null);
      if (!canSaveLocally) todo.push(holding.symbol);
    }
  }
  return todo;
}

/**
 * Persist quantity × dividend per share for the stocks currently invested.
 * A missing provider rate stays unknown, never stored as zero.
 * A later empty quote leaves a saved yearly amount in place.
 * A quantity change keeps the saved per-share and rewrites yearly as the new quantity times that rate.
 * `refreshSymbols` limits the write to quotes that returned a dividend per share, including zero.
 * A full-book write also drops holdings that are no longer invested.
 */
export function rememberDividends(reference, holdings, refreshSymbols = null) {
  const refresh = refreshSymbols == null
    ? null
    : new Set((refreshSymbols || []).map(bareSymbol).filter(Boolean));
  const book = holdingsFrom(holdings);
  const dividends = { ...(reference?.dividends || {}) };
  const quoted = reference?.quoted || {};
  let changed = false;
  for (const holding of book) {
    if (holding.quantity == null) continue;
    if (refresh && !refresh.has(holding.symbol)) continue;
    const prev = dividends[holding.symbol];
    const savedRate = prev && prev.perShare != null && Number.isFinite(Number(prev.perShare))
      ? Number(prev.perShare)
      : null;
    const qtyChanged = prev && holding.quantity != null && Number(prev.quantity) !== holding.quantity;
    // Quantity-only change: keep the same dividend per share and rescale yearly.
    if (!refresh && qtyChanged && savedRate != null) {
      const row = {
        quantity: holding.quantity,
        perShare: savedRate,
        yearly: holding.quantity * savedRate,
      };
      if (
        Number(prev.quantity) === row.quantity
        && Number(prev.perShare) === row.perShare
        && Number(prev.yearly) === row.yearly
      ) continue;
      dividends[holding.symbol] = row;
      changed = true;
      continue;
    }
    // Unchanged saved rows stay as they are, even if the rate map drifted.
    if (!refresh && prev && Number(prev.quantity) === holding.quantity && savedRate != null) continue;
    const rate = knownPerShare(reference, holding.symbol);
    if (rate == null && prev && Number.isFinite(Number(prev.yearly)) && Number(prev.yearly) > 0) continue;
    if (rate == null && !quoted[holding.symbol]) continue;
    // A quoted stock with a yield but no per-share rate still contributes via yield × value.
    // Do not write a zero yearly row that would hide that fallback.
    if (rate == null && positiveRate(reference?.dividendYields?.[holding.symbol]) != null) continue;
    if (rate == null) continue; // Unknown is not evidence of zero payouts.
    const perShare = rate;
    const row = {
      quantity: holding.quantity,
      perShare,
      yearly: holding.quantity * perShare,
    };
    if (
      prev
      && Number(prev.quantity) === row.quantity
      && Number(prev.perShare) === row.perShare
      && Number(prev.yearly) === row.yearly
    ) continue;
    dividends[holding.symbol] = row;
    changed = true;
  }
  if (!refresh) {
    const keep = new Set(book.map((holding) => holding.symbol));
    for (const symbol of Object.keys(dividends)) {
      if (keep.has(bareSymbol(symbol))) continue;
      delete dividends[symbol];
      changed = true;
    }
  }
  if (!changed) return reference;
  let totalYearly = 0;
  for (const row of Object.values(dividends)) {
    const yearly = Number(row?.yearly);
    if (Number.isFinite(yearly)) totalYearly += yearly;
  }
  return { ...(reference || {}), dividends, totalYearly };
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
    if (quote?.dividendPerShare != null && quote.dividendPerShare !== '' && Number.isFinite(Number(quote.dividendPerShare)) && Number(quote.dividendPerShare) >= 0) {
      dividendPerShare[symbol] = Number(quote.dividendPerShare);
    }
    const company = String(quote?.name || '').trim();
    if (company && company.toUpperCase() !== symbol) names[symbol] = company;
    const paidOn = String(quote?.lastDividendDate || '');
    const paid = Number(quote?.lastDividendAmount);
    if (/^\d{4}-\d{2}-\d{2}$/.test(paidOn) && Number.isFinite(paid) && paid > 0) {
      lastDividends[symbol] = { date: paidOn, amount: paid };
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
    totalYearly: reference?.totalYearly ?? null,
  };
}
