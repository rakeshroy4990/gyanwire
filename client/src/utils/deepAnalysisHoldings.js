function toNumber(value) {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function normalizeSearchSymbol(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\.(NS|BO)$/i, '')
    .replace(/-(EQ|BE|BZ|SM)$/i, '')
    .replace(/[^A-Z0-9.&^-]/g, '');
}

function normalizeNameText(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function holdingMarketValue(row) {
  const direct = toNumber(row?.value ?? row?.currentValue ?? row?.marketValue ?? row?.current);
  if (direct != null && direct > 0) return direct;
  const qty = toNumber(row?.quantity ?? row?.qty);
  const price = toNumber(
    row?.price ?? row?.lastPrice ?? row?.last ?? row?.ltp ?? row?.averagePrice ?? row?.average,
  );
  if (qty != null && price != null && qty > 0 && price > 0) return qty * price;
  return 0;
}

function holdingPrice(row) {
  return toNumber(row?.price ?? row?.lastPrice ?? row?.last ?? row?.ltp);
}

function quantityOrNull(value) {
  return toNumber(value);
}

function holdingQuantityBuckets(row) {
  const settled = quantityOrNull(row?.settledQty);
  const t1 = quantityOrNull(row?.t1Qty ?? row?.t1_quantity);
  const pledged = quantityOrNull(row?.pledgedQty ?? row?.collateral_quantity);
  const mtf = quantityOrNull(row?.mtfQty ?? (row?.mtf && typeof row.mtf === 'object' ? row.mtf.quantity : row?.mtf));
  const sellable = quantityOrNull(row?.sellableQty);
  if (settled != null || t1 != null || pledged != null || mtf != null || sellable != null) {
    return {
      settledQty: settled,
      t1Qty: t1,
      pledgedQty: pledged,
      mtfQty: mtf,
      sellableQty: sellable != null ? sellable : settled,
    };
  }
  return {
    settledQty: null,
    t1Qty: null,
    pledgedQty: null,
    mtfQty: null,
    sellableQty: null,
  };
}

function addNullable(left, right) {
  if (left == null && right == null) return null;
  return (left ?? 0) + (right ?? 0);
}

function holdingAveragePrice(row, quantity, currentValue) {
  const direct = toNumber(row?.averagePrice ?? row?.average ?? row?.average_price ?? row?.avgPrice);
  if (direct != null && direct > 0) return direct;
  const pnl = toNumber(row?.pnl);
  if (pnl != null && currentValue > 0 && quantity != null && quantity > 0) {
    const invested = currentValue - pnl;
    if (invested > 0) return invested / quantity;
  }
  return null;
}

function holdingInvestedValue(row, quantity) {
  const explicit = toNumber(row?.investedValue ?? row?.invested ?? row?.costBasis);
  if (explicit != null && explicit >= 0) return explicit;
  const avg = toNumber(row?.averagePrice ?? row?.average ?? row?.average_price ?? row?.avgPrice);
  if (quantity > 0 && avg != null && avg > 0) return quantity * avg;
  // Only infer cost from a genuine current value and P&L, not from an average-price fallback.
  const current = toNumber(row?.value ?? row?.currentValue ?? row?.marketValue ?? row?.current);
  const price = holdingPrice(row);
  const market = current != null && current > 0 ? current : (quantity > 0 && price > 0 ? quantity * price : null);
  const pnl = toNumber(row?.pnl);
  return market != null && pnl != null && market - pnl >= 0 ? market - pnl : null;
}

/**
 * Ranks holdings by market value or original invested capital, keeping market-value weights.
 * Deduplicates by listing identity and returns up to `limit` holdings (default 5).
 */
export function rankTopHoldings(holdings, limit = 5, { rankBy = 'market' } = {}) {
  if (!Array.isArray(holdings) || !holdings.length) return [];
  const merged = new Map();
  let totalValue = 0;

  for (const row of holdings) {
    const symbol = normalizeSearchSymbol(row?.symbol ?? row?.tradingsymbol ?? row?.ticker);
    if (!symbol) continue;
    const exchange = String(row?.exchange || '').trim().toUpperCase();
    const isin = String(row?.isin || '').trim().toUpperCase();
    const key = `${symbol}|${exchange}|${isin}`;
    const value = holdingMarketValue(row);
    const quantity = toNumber(row?.quantity ?? row?.qty) || 0;
    const investedValue = holdingInvestedValue(row, quantity);
    totalValue += value;
    const existing = merged.get(key);
    if (existing) {
      existing.value += value;
      existing.quantity += quantity;
      existing.investedValue = existing.investedValue == null || investedValue == null
        ? null : existing.investedValue + investedValue;
    } else {
      merged.set(key, {
        symbol,
        exchange,
        isin,
        name: String(row?.name || row?.company || symbol).trim(),
        value,
        quantity,
        investedValue,
      });
    }
  }

  const rankValue = rankBy === 'invested' ? 'investedValue' : 'value';
  return [...merged.values()]
    .filter(item => rankBy !== 'invested' || (item.quantity > 0 && item.investedValue > 0))
    .sort((a, b) => (b[rankValue] - a[rankValue]) || a.symbol.localeCompare(b.symbol))
    .slice(0, Math.max(1, limit))
    .map((item, idx) => ({
      rank: idx + 1,
      symbol: item.symbol,
      exchange: item.exchange,
      isin: item.isin,
      name: item.name,
      value: item.value,
      quantity: item.quantity,
      investedValue: item.investedValue,
      weightPct: totalValue > 0 ? Math.round((item.value / totalValue) * 1000) / 10 : null,
    }));
}

/**
 * Summarizes the user's connected share portfolio into total value and a lookup map by normalized symbol.
 */
export function summarizePortfolioHoldings(holdings) {
  if (!Array.isArray(holdings) || !holdings.length) {
    return { totalValue: 0, count: 0, bySymbol: {} };
  }
  const merged = new Map();
  const conflicts = new Set();
  let totalValue = 0;

  for (const row of holdings) {
    const symbol = normalizeSearchSymbol(row?.symbol ?? row?.tradingsymbol ?? row?.ticker);
    if (!symbol) continue;
    const value = holdingMarketValue(row);
    const quantity = toNumber(row?.quantity ?? row?.qty);
    const buckets = holdingQuantityBuckets(row);
    const price = holdingPrice(row);
    const avg = holdingAveragePrice(row, quantity, value);
    const pnl = toNumber(row?.pnl);
    totalValue += value;
    const isin = String(row?.isin || '').trim().toUpperCase();
    const exchange = String(row?.exchange || '').trim().toUpperCase();
    if (conflicts.has(symbol)) continue;

    const existing = merged.get(symbol);
    if (existing) {
      const differentVenues = existing.exchange && exchange && existing.exchange !== exchange;
      // A shared ISIN identifies the issuer, not the venue where the shares were bought.
      // Keep venue-specific lots from inheriting whichever exchange happened to arrive first.
      if ((existing.isin && isin && existing.isin !== isin) || ((differentVenues || existing.multiVenue) && !(isin && isin === existing.isin))) {
        conflicts.add(symbol);
        merged.delete(symbol);
        continue;
      }
      if (differentVenues) existing.multiVenue = true;
      existing.exchange = existing.multiVenue ? '' : existing.exchange || exchange;
      existing.isin ||= isin;
      const prevInvested = existing.investedValue || 0;
      const addInvested = avg != null && quantity > 0 ? avg * quantity : (pnl != null ? value - pnl : 0);
      existing.value += value;
      existing.quantity = addNullable(existing.quantity, quantity);
      existing.settledQty = addNullable(existing.settledQty, buckets.settledQty);
      existing.t1Qty = addNullable(existing.t1Qty, buckets.t1Qty);
      existing.pledgedQty = addNullable(existing.pledgedQty, buckets.pledgedQty);
      existing.mtfQty = addNullable(existing.mtfQty, buckets.mtfQty);
      existing.sellableQty = addNullable(existing.sellableQty, buckets.sellableQty);
      existing.investedValue = prevInvested + Math.max(0, addInvested);
      if (existing.multiVenue) {
        existing.price = null;
        existing.quoteSession = null;
      } else if (price != null && price > 0) {
        existing.price = price;
        existing.quoteSession = row.quoteSession ?? null;
      }
      if (existing.quantity > 0 && existing.investedValue > 0) {
        existing.averagePrice = existing.investedValue / existing.quantity;
      }
      if (pnl != null) {
        existing.pnl = (existing.pnl ?? 0) + pnl;
      }
    } else {
      const investedValue = avg != null && quantity > 0
        ? avg * quantity
        : (pnl != null && value > 0 ? Math.max(0, value - pnl) : null);
      merged.set(symbol, {
        symbol,
        exchange,
        isin,
        quoteSession: row.quoteSession ?? null,
        adjustmentStatus: row.adjustmentStatus ?? null,
        name: String(row?.name || row?.company || symbol).trim(),
        quantity,
        settledQty: buckets.settledQty,
        t1Qty: buckets.t1Qty,
        pledgedQty: buckets.pledgedQty,
        mtfQty: buckets.mtfQty,
        sellableQty: buckets.sellableQty,
        price: price != null && price > 0 ? price : (quantity > 0 && value > 0 ? value / quantity : null),
        averagePrice: avg,
        value,
        investedValue,
        pnl: pnl != null ? pnl : (investedValue != null && value > 0 ? value - investedValue : null),
      });
    }
  }

  const bySymbol = {};
  for (const [symbol, item] of merged.entries()) {
    const weightPct = totalValue > 0 && item.value > 0
      ? Math.round((item.value / totalValue) * 1000) / 10
      : null;
    const profitLossPct = item.investedValue != null && item.investedValue > 0 && item.pnl != null
      ? Math.round((item.pnl / item.investedValue) * 1000) / 10
      : null;
    bySymbol[symbol] = {
      ...item,
      weightPct,
      profitLossPct,
    };
  }

  return {
    totalValue: Math.round(totalValue),
    count: merged.size,
    bySymbol,
    ...(conflicts.size ? { identityConflicts: [...conflicts] } : {}),
  };
}

/**
 * Matches a user search query (ticker symbol, exchange-suffixed symbol, or company name)
 * against all holdings in a summarized portfolio.
 */
export function matchPortfolioHolding(summary, query) {
  const bySymbol = summary?.bySymbol;
  if (!bySymbol || !query) return null;

  const sym = normalizeSearchSymbol(query);
  if (sym && bySymbol[sym]) return bySymbol[sym];

  const qNorm = normalizeNameText(query);
  if (!qNorm) return null;

  const items = Object.values(bySymbol);

  // 1. Exact normalized company name match
  const exactName = items.find((item) => normalizeNameText(item.name) === qNorm);
  if (exactName) return exactName;

  // 2. Compact alphanumeric match (e.g. "HDFC Bank" -> "hdfcbank" === symbol "HDFCBANK")
  const compact = qNorm.replace(/\s+/g, '').toUpperCase();
  if (compact && bySymbol[compact]) return bySymbol[compact];

  if (qNorm.length < 3) return null;

  // 3. Prefix match on symbol or company name (prefer largest holding if multiple)
  const prefixMatches = items.filter((item) => {
    const itemName = normalizeNameText(item.name);
    return item.symbol.startsWith(sym || compact) || itemName.startsWith(qNorm);
  });
  if (prefixMatches.length) {
    return prefixMatches.sort((a, b) => (b.value - a.value) || a.symbol.localeCompare(b.symbol))[0];
  }

  // 4. Substring match on company name (prefer largest holding)
  const subMatches = items.filter((item) => normalizeNameText(item.name).includes(qNorm));
  if (subMatches.length) {
    return subMatches.sort((a, b) => (b.value - a.value) || a.symbol.localeCompare(b.symbol))[0];
  }

  return null;
}

export function findUserHolding(holdings, query) {
  if (!query) return null;
  const summary = summarizePortfolioHoldings(holdings);
  return matchPortfolioHolding(summary, query);
}
