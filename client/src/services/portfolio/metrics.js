import { assetClassOf, inWeightRules } from './assets.js';
import { THRESHOLDS as T } from './thresholds.js';

function num(value) {
  if (value == null || value === '') return null;
  const amount = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : null;
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + (row[key] || 0), 0);
}

/** Whole rupees, en-IN, for headlines. */
export function rupeeWhole(value) {
  if (value == null || !Number.isFinite(Number(value))) return '';
  const rounded = Math.round(Number(value));
  const body = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.abs(rounded));
  return rounded < 0 ? `-₹${body}` : `₹${body}`;
}

/** A book ratio as a percent. 0.10 → "10%". */
export function percentText(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return '';
  const value = ratio * 100;
  const digits = Math.abs(value - Math.round(value)) < 0.05 ? 0 : 1;
  const body = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${body}%`;
}

/** Gain needed to get back to the average price. -50% → 100%. */
export function breakEvenGain(returnPct) {
  if (returnPct == null || !Number.isFinite(returnPct) || returnPct <= -1) return null;
  return (1 / (1 + returnPct)) - 1;
}

/** One rupee order for the headline and the winners and losers panel. */
export function rankedMovers(rows) {
  const list = rows || [];
  const gainers = list
    .filter((row) => (row.pnl != null && row.pnl > 0) || (row.pnl == null && row.returnPct > 0))
    .sort((a, b) => (b.pnl ?? 0) - (a.pnl ?? 0) || (b.returnPct ?? 0) - (a.returnPct ?? 0) || a.symbol.localeCompare(b.symbol));
  const losers = list
    .filter((row) => (row.pnl != null && row.pnl < 0) || (row.pnl == null && row.returnPct != null && row.returnPct < 0))
    .sort((a, b) => (a.pnl ?? 0) - (b.pnl ?? 0) || (a.returnPct ?? 0) - (b.returnPct ?? 0) || a.symbol.localeCompare(b.symbol));
  return { gainers, losers };
}

/** Deep losers that share a mapped sector. Unmapped names are not called a sector. */
export function deepLoserClusters(rows) {
  const map = new Map();
  for (const row of rows || []) {
    if (!row.sector) continue;
    const bucket = map.get(row.sector) || [];
    bucket.push(row.symbol);
    map.set(row.sector, bucket);
  }
  return [...map.entries()]
    .filter(([, symbols]) => symbols.length >= 2)
    .map(([sector, symbols]) => ({ sector, count: symbols.length, symbols }))
    .sort((a, b) => b.count - a.count || a.sector.localeCompare(b.sector));
}

/**
 * Excel-style XIRR. Cashflows are { date, amount }. Returns a ratio, or null when it cannot converge.
 * Dates need at least two distinct days and both a negative and a positive amount.
 */
export function xirr(cashflows, guess = 0.1) {
  if (!Array.isArray(cashflows) || cashflows.length < 2) return null;
  const parsed = cashflows.map((row) => ({
    time: new Date(row.date).getTime(),
    amount: num(row.amount),
  }));
  if (parsed.some((row) => !Number.isFinite(row.time) || row.amount == null)) return null;
  if (!parsed.some((row) => row.amount < 0) || !parsed.some((row) => row.amount > 0)) return null;
  const origin = Math.min(...parsed.map((row) => row.time));
  const year = 365 * 24 * 60 * 60 * 1000;
  const years = parsed.map((row) => (row.time - origin) / year);
  if (Math.max(...years) - Math.min(...years) < 1 / 365) return null;
  let rate = guess;
  for (let step = 0; step < 60; step += 1) {
    let npv = 0;
    let slope = 0;
    for (let index = 0; index < parsed.length; index += 1) {
      const growth = (1 + rate) ** years[index];
      if (!Number.isFinite(growth) || growth === 0) return null;
      npv += parsed[index].amount / growth;
      slope += (-years[index] * parsed[index].amount) / ((1 + rate) * growth);
    }
    if (Math.abs(npv) < 1e-6) return rate;
    if (!Number.isFinite(slope) || slope === 0) return null;
    const next = rate - npv / slope;
    if (!Number.isFinite(next) || next <= -0.999) return null;
    if (Math.abs(next - rate) < 1e-7) return next;
    rate = next;
  }
  return null;
}

function rowFrom(raw) {
  const symbol = String(raw?.symbol || raw?.tradingsymbol || '').trim();
  if (!symbol) return null;
  const quantity = num(raw.quantity);
  const last = num(raw.lastPrice ?? raw.last_price ?? raw.last ?? raw.price);
  const average = num(raw.averagePrice ?? raw.average_price ?? raw.average);
  const directValue = num(raw.value);
  let value = null;
  let qty = quantity;
  if (quantity != null && quantity > 0 && last != null) value = quantity * last;
  else if (directValue != null && directValue > 0) {
    value = directValue;
    qty = quantity != null && quantity > 0 ? quantity : 1;
  }
  if (value == null) return { symbol, unpriced: true };
  const investedFromAverage = average != null && qty != null ? qty * average : null;
  const invested = investedFromAverage != null ? investedFromAverage : num(raw.invested);
  const pnlField = num(raw.pnl);
  const pnl = pnlField != null ? pnlField : (invested != null ? value - invested : null);
  const returnPct = invested != null && invested !== 0 ? (value - invested) / invested : null;
  const dayChange = num(raw.dayChange ?? raw.day_change);
  const dayPoints = num(raw.dayChangePercentage ?? raw.day_change_percentage ?? raw.dayChangePct);
  return {
    symbol,
    name: String(raw.name || '').trim(),
    unpriced: false,
    quantity: qty,
    value,
    invested,
    pnl,
    returnPct,
    dayChange,
    dayChangeRatio: dayPoints == null ? null : dayPoints / 100,
    sector: String(raw.sector || '').trim(),
    sectorDirectoryOnly: raw.sectorDirectoryOnly === true,
    assetClass: assetClassOf(raw),
    beta: num(raw.beta),
    dividendYield: num(raw.dividendYield ?? raw.dividend_yield),
    dividendPerShare: num(raw.dividendPerShare ?? raw.dividend_per_share),
    trades: Array.isArray(raw.trades) ? raw.trades : [],
  };
}

function mergeRows(rows) {
  const map = new Map();
  for (const row of rows) {
    const prev = map.get(row.symbol);
    if (!prev) {
      map.set(row.symbol, { ...row, trades: [...row.trades] });
      continue;
    }
    prev.quantity = (prev.quantity || 0) + (row.quantity || 0);
    prev.value += row.value;
    prev.invested = prev.invested == null && row.invested == null ? null : (prev.invested || 0) + (row.invested || 0);
    prev.pnl = prev.pnl == null && row.pnl == null ? null : (prev.pnl || 0) + (row.pnl || 0);
    prev.dayChange = prev.dayChange == null && row.dayChange == null ? null : (prev.dayChange || 0) + (row.dayChange || 0);
    prev.trades.push(...row.trades);
    // A verified directory match cannot be recovered by a ticker-only fallback
    // if another listing with the same ticker is missing or conflicts.
    if (prev.sectorDirectoryOnly || row.sectorDirectoryOnly) {
      if (prev.sector !== row.sector) prev.sector = '';
      prev.sectorDirectoryOnly = true;
    } else if (prev.sector && row.sector && prev.sector !== row.sector) prev.sector = '';
    else prev.sector = prev.sector || row.sector;
    prev.name = prev.name || row.name;
    if (prev.assetClass && row.assetClass && prev.assetClass !== row.assetClass) prev.assetClass = 'other';
    else prev.assetClass = prev.assetClass || row.assetClass;
    if (prev.beta != null && row.beta != null && prev.beta !== row.beta) prev.beta = null;
    else if (prev.beta == null) prev.beta = row.beta;
    if (prev.dividendYield != null && row.dividendYield != null && prev.dividendYield !== row.dividendYield) {
      prev.dividendYield = null;
    } else if (prev.dividendYield == null) prev.dividendYield = row.dividendYield;
    if (prev.dividendPerShare != null && row.dividendPerShare != null && prev.dividendPerShare !== row.dividendPerShare) {
      prev.dividendPerShare = null;
    } else if (prev.dividendPerShare == null) prev.dividendPerShare = row.dividendPerShare;
  }
  return [...map.values()].map((row) => ({
    ...row,
    returnPct: row.invested != null && row.invested !== 0 ? (row.value - row.invested) / row.invested : null,
    pnl: row.pnl != null ? row.pnl : (row.invested != null ? row.value - row.invested : null),
  }));
}

function portfolioXirr(rows, now) {
  const flows = [];
  for (const row of rows) {
    for (const trade of row.trades) {
      const amount = num(trade.amount);
      if (amount == null || !trade.date) continue;
      flows.push({ date: trade.date, amount });
    }
  }
  if (!flows.length) return null;
  const holdingsValue = sum(rows, 'value');
  flows.push({ date: now, amount: holdingsValue });
  const rate = xirr(flows);
  return rate == null ? null : rate;
}

/**
 * Holdings weights sum to 1. Cash is reported beside the book and is not a holding.
 * A missing price is skipped. A missing cash figure stays null — it is not treated as zero.
 */
export function measurePortfolio(holdings, cashInput = null, { now = new Date() } = {}) {
  const parsed = (holdings || []).map(rowFrom).filter(Boolean);
  const unpriced = parsed.filter((row) => row.unpriced).length;
  const merged = mergeRows(parsed.filter((row) => !row.unpriced));
  const holdingsValue = sum(merged, 'value');
  const weightsReady = holdingsValue > 0;
  const rows = merged
    .map((row) => ({ ...row, weight: weightsReady ? row.value / holdingsValue : 0 }))
    .sort((a, b) => b.weight - a.weight || a.symbol.localeCompare(b.symbol));

  const weightSum = sum(rows, 'weight');
  const hhi = rows.reduce((total, row) => total + row.weight ** 2, 0);
  const effectiveN = hhi > 0 ? 1 / hhi : null;

  const hasMarket = rows.some((row) => inWeightRules(row.assetClass));
  const scored = rows.map((row) => ({
    ...row,
    inScore: hasMarket ? inWeightRules(row.assetClass) : true,
  }));
  const basis = scored.filter((row) => row.inScore);

  const sectorMap = new Map();
  for (const row of basis) {
    if (!row.sector) continue;
    const bucket = sectorMap.get(row.sector) || { name: row.sector, weight: 0, symbols: [] };
    bucket.weight += row.weight;
    bucket.symbols.push(row.symbol);
    sectorMap.set(row.sector, bucket);
  }
  const sectorWeights = [...sectorMap.values()].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));

  const equity = scored.filter((row) => row.assetClass === 'equity');
  const equityValue = sum(equity, 'value');
  const mappedEquity = sum(equity.filter((row) => row.sector), 'value');
  const sectorCoverage = equityValue > 0 ? mappedEquity / equityValue : null;

  const withReturn = basis.filter((row) => row.returnPct != null);
  const profitable = withReturn.filter((row) => row.returnPct > 0);
  const deepLosers = withReturn.filter((row) => row.returnPct <= -T.DEEP_LOSS);
  const tiny = scored.filter((row) => row.weight < T.TINY_POSITION);
  const assetWeight = (name) => sum(scored.filter((row) => row.assetClass === name), 'weight');

  const investedRows = rows.filter((row) => row.invested != null);
  const invested = investedRows.length === rows.length && rows.length ? sum(rows, 'invested') : null;
  const pnlRows = rows.filter((row) => row.pnl != null);
  const pnl = pnlRows.length === rows.length && rows.length ? sum(rows, 'pnl') : null;
  const pnlPct = pnl != null && invested ? pnl / invested : null;

  const dayRows = rows.filter((row) => row.dayChange != null);
  const dayChange = rows.length && dayRows.length === rows.length ? sum(rows, 'dayChange') : null;
  const dayBase = dayChange != null ? holdingsValue - dayChange : null;
  const ratioRows = rows.filter((row) => row.dayChangeRatio != null);
  const weightedDay = rows.length && ratioRows.length === rows.length
    ? ratioRows.reduce((total, row) => total + row.weight * row.dayChangeRatio, 0)
    : null;
  const dayChangePct = dayChange != null && dayBase
    ? dayChange / dayBase
    : weightedDay;

  const cash = cashInput == null || cashInput === '' ? null : num(cashInput);
  const totalValue = rows.length ? holdingsValue + (cash || 0) : null;
  const cashPct = cash != null && totalValue ? cash / totalValue : null;
  const cashDragMonthly = cash != null ? cash * (T.CASH_BENCHMARK_ANNUAL / 12) : null;

  return {
    rows: scored,
    unpriced,
    holdingsValue,
    totalValue,
    invested,
    pnl,
    pnlPct,
    dayChange,
    dayChangePct,
    cash,
    cashPct,
    cashDragMonthly,
    holdings: scored.length,
    sectors: sectorWeights.length,
    sectorWeights,
    sectorCoverage,
    assetWeights: {
      sgb: assetWeight('sgb'),
      mf: assetWeight('mf'),
      etf: assetWeight('etf'),
      etfUnmapped: sum(scored.filter((row) => row.assetClass === 'etf' && !row.sector), 'weight'),
      equityUnmapped: sum(equity.filter((row) => !row.sector), 'weight'),
    },
    effectiveN,
    maxWeight: basis[0]?.weight ?? null,
    largestSymbol: basis[0]?.symbol || '',
    top5: basis.length ? basis.slice(0, 5).reduce((total, row) => total + row.weight, 0) : null,
    topSymbols: basis.slice(0, 5).map((row) => row.symbol),
    profitRatio: withReturn.length ? profitable.length / withReturn.length : null,
    profitableCount: profitable.length,
    returnCount: withReturn.length,
    deepLosers,
    tinyCount: tiny.length,
    tinyRatio: scored.length ? tiny.length / scored.length : null,
    tinySharePct: scored.length ? (tiny.length / scored.length) * 100 : null,
    weightsSum: weightSum,
    xirr: rows.length ? portfolioXirr(rows, now) : null,
  };
}
