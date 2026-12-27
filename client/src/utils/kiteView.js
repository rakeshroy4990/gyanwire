import { kiteSellableQuantity } from './deepAnalysisStockInput.js';

const TOOLS = {
  get_holdings: 'holdings',
  get_positions: 'positions',
  get_margins: 'margins',
  get_mf_holdings: 'funds',
};

const EMPTY = () => ({ missing: true, error: '', text: '', rows: [] });

/** Same account shape the Overview, Holdings, Learn, and News pages already render. */
export function kiteAccount(results) {
  const view = readKite(results);
  return {
    holdings: view.holdings.rows.map(accountHolding).filter((row) => row.symbol),
    funds: view.funds.rows.map(accountFund).filter((row) => row.name),
    news: [],
    positions: view.positions.rows,
    margins: view.margins.rows,
  };
}

function accountHolding(row) {
  const quantity = row.quantity;
  const price = row.last;
  return {
    symbol: row.symbol,
    name: '',
    exchange: row.exchange || '',
    ...(row.isin ? { isin: row.isin } : {}),
    ...(row.quoteSession ? { quoteSession: row.quoteSession } : {}),
    quantity: quantity ?? '',
    settledQty: row.settledQty ?? null,
    t1Qty: row.t1Qty ?? null,
    pledgedQty: row.pledgedQty ?? null,
    mtfQty: row.mtfQty ?? null,
    sellableQty: row.sellableQty ?? null,
    value: quantity != null && price != null ? quantity * price : '',
    price: price ?? '',
    change: row.change ?? '',
    average: row.average ?? '',
    pnl: row.pnl ?? '',
    dayChange: row.dayChange ?? '',
    dayChangePct: row.dayChangePct ?? '',
  };
}

function accountFund(row) {
  const invested = row.quantity != null && row.average != null ? row.quantity * row.average : '';
  const current = row.quantity != null && row.last != null ? row.quantity * row.last : '';
  return {
    id: row.name,
    name: row.name,
    category: '',
    subcategory: '',
    invested,
    current,
    pnl: row.pnl ?? '',
    returnPct: invested && row.pnl != null ? (row.pnl / invested) * 100 : '',
    xirr: '',
    url: '',
  };
}

export function readKite(results) {
  const view = {
    holdings: EMPTY(),
    positions: EMPTY(),
    margins: EMPTY(),
    funds: EMPTY(),
  };
  for (const result of results || []) {
    const key = TOOLS[result?.name];
    if (!key) continue;
    const section = view[key];
    section.missing = false;
    if (result.ok === false) {
      section.error = result.text || 'Kite could not read this.';
      section.rows = [];
      continue;
    }
    section.rows = rowsFor(key, result.data);
    if (!section.rows.length && typeof result.text === 'string') section.text = result.text;
  }
  return view;
}

export function safeKiteAuthorizeUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'mcp.kite.trade') return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function openKiteSignIn(url, openWindow) {
  const popup = openWindow(url, 'gyanwire-kite', 'popup,width=520,height=760');
  if (!popup) {
    return {
      ok: false,
      message: 'The browser blocked the Kite window. Allow pop-ups for this site, then try Connect again.',
    };
  }
  return { ok: true, popup };
}

export function kiteReturn(data, origin, expectedOrigin) {
  if (origin !== expectedOrigin || !data || data.source !== 'gyanwire-kite') return null;
  if (data.error === 'denied') return { error: 'Kite did not connect.' };
  if (data.error) return { error: 'Kite could not finish connecting.' };
  return { connected: true };
}

export function kiteNotice(message) {
  const text = String(message || '');
  if (/cloudfront|request blocked|403 error/i.test(text)) {
    return 'Kite blocked this refresh. The last saved copy is unchanged. Connect again to download a new copy.';
  }
  return text;
}

function rowsFor(key, data) {
  if (key === 'positions') return positionRows(data);
  if (key === 'margins') return marginRows(data);
  if (key === 'funds') return fundRows(asList(data));
  return holdingRows(asList(data));
}

function asList(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.holdings)) return data.holdings;
  if (data && Array.isArray(data.data)) return data.data;
  if (data && typeof data === 'object') return [data];
  return [];
}

function holdingRows(items) {
  return items.filter(isRow).map((item) => {
    const quantity = kiteQuantity(item);
    const buckets = kiteSellableQuantity(item);
    const average = numberOf(item.average_price);
    const last = numberOf(item.last_price);
    const isin = text(item.isin);
    const quoteSession = text(item.quoteSession);
    return {
      symbol: text(item.tradingsymbol),
      exchange: text(item.exchange),
      ...(isin ? { isin } : {}),
      ...(quoteSession ? { quoteSession } : {}),
      quantity,
      settledQty: buckets.settledQty,
      t1Qty: buckets.t1Qty,
      pledgedQty: buckets.pledgedQty,
      mtfQty: buckets.mtfQty,
      sellableQty: buckets.sellableQty,
      average,
      last,
      pnl: kitePnl(item, quantity, last, average),
      change: numberOf(item.day_change_percentage),
      dayChange: kiteDayPnl(item, quantity, last),
      dayChangePct: numberOf(item.day_change_percentage),
    };
  }).filter((row) => row.symbol || row.quantity != null);
}

/** Kite web quantity: settled + T+1 + pledged + MTF. */
function kiteQuantity(item) {
  const settled = numberOf(item.quantity) ?? 0;
  const t1 = numberOf(item.t1_quantity) ?? 0;
  const pledged = numberOf(item.collateral_quantity) ?? 0;
  const mtf = item.mtf && typeof item.mtf === 'object' ? (numberOf(item.mtf.quantity) ?? 0) : 0;
  if (item.quantity == null && item.t1_quantity == null && item.collateral_quantity == null && mtf === 0) {
    return null;
  }
  return settled + t1 + pledged + mtf;
}

function kitePnl(item, quantity, last, average) {
  if (quantity != null && last != null && average != null) return (last - average) * quantity;
  return numberOf(item.pnl);
}

function kiteDayPnl(item, quantity, last) {
  if (quantity == null) return null;
  const close = numberOf(item.close_price);
  if (last != null && last !== 0 && close != null && close > 0) return (last - close) * quantity;
  const day = numberOf(item.day_change);
  return day == null ? null : day * quantity;
}

function positionRows(data) {
  const source = data && typeof data === 'object' && !Array.isArray(data) ? data : { net: asList(data) };
  if (Array.isArray(source.data)) return positionList(source.data);
  const rows = [];
  for (const book of ['day', 'net']) {
    const list = Array.isArray(source[book]) ? source[book] : [];
    rows.push(...positionList(list, book));
  }
  return rows;
}

function positionList(list, fallbackBook) {
  const rows = [];
  for (const item of list) {
    if (!isRow(item)) continue;
    rows.push({
      book: text(item.view) || fallbackBook || 'net',
      symbol: text(item.tradingsymbol),
      quantity: numberOf(item.quantity),
      product: text(item.product),
      pnl: numberOf(item.pnl ?? item.m2m ?? item.unrealised),
    });
  }
  return rows;
}

function marginRows(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const rows = [];
  for (const book of ['equity', 'commodity']) {
    const item = data[book];
    if (!item || typeof item !== 'object') continue;
    rows.push({
      book,
      net: numberOf(item.net),
      available: cash(item.available),
      used: cash(item.utilised),
    });
  }
  return rows;
}

function fundRows(items) {
  return items.filter(isRow).map((item) => ({
    name: text(item.fund) || text(item.tradingsymbol),
    quantity: numberOf(item.quantity),
    average: numberOf(item.average_price),
    last: numberOf(item.last_price),
    pnl: numberOf(item.pnl),
  })).filter((row) => row.name);
}

function cash(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'object') return numberOf(value.cash);
  return numberOf(value);
}

function isRow(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value) {
  return value == null ? '' : String(value).trim();
}

function numberOf(value) {
  if (value == null || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}
