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
    .replace(/[^A-Z0-9.&^-]/g, '');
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

/**
 * Ranks a user's connected Kite/Tickertape holdings by market value (largest portfolio weight first),
 * deduplicates by bare NSE/BSE ticker symbol, and returns up to `limit` top holdings (default 5).
 */
export function rankTopHoldings(holdings, limit = 5) {
  if (!Array.isArray(holdings) || !holdings.length) return [];
  const merged = new Map();
  let totalValue = 0;

  for (const row of holdings) {
    const symbol = normalizeSearchSymbol(row?.symbol ?? row?.tradingsymbol ?? row?.ticker);
    if (!symbol) continue;
    const value = holdingMarketValue(row);
    totalValue += value;
    const existing = merged.get(symbol);
    if (existing) {
      existing.value += value;
    } else {
      merged.set(symbol, {
        symbol,
        name: String(row?.name || row?.company || symbol).trim(),
        value,
      });
    }
  }

  return [...merged.values()]
    .sort((a, b) => (b.value - a.value) || a.symbol.localeCompare(b.symbol))
    .slice(0, Math.max(1, limit))
    .map((item, idx) => ({
      rank: idx + 1,
      symbol: item.symbol,
      name: item.name,
      value: item.value,
      weightPct: totalValue > 0 ? Math.round((item.value / totalValue) * 1000) / 10 : null,
    }));
}
