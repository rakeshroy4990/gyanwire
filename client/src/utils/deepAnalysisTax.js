import { EQUITY_DELIVERY } from '../services/strategy/taxRates.js';
import { businessTypeFromStock } from './deepAnalysisBusinessType.js';

const QTY_EPS = 1e-6;

function num(value) {
  if (value == null || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function isoDate(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function addMonths(iso, months) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, day));
  return date.toISOString().slice(0, 10);
}

function pct(rate) {
  return `${Number((rate * 100).toFixed(2)).toString().replace(/\.0+$/, '')}%`;
}

function exemptionLabel(inr) {
  return `₹${Number(inr).toLocaleString('en-IN')}`;
}

export function isLongTermLot(acquiredOn, asOf, rates = EQUITY_DELIVERY) {
  if (!acquiredOn || !asOf) return false;
  return asOf > addMonths(acquiredOn, rates.holdingMonthsLong);
}

export function taxInstrumentFromStock(stock) {
  const type = businessTypeFromStock(stock || {});
  if (type !== 'fund_or_trust') return 'equity';
  const blob = `${stock?.sector || ''} ${stock?.industry || ''} ${stock?.name || ''} ${stock?.companyName || ''} ${stock?.symbol || ''}`.toLowerCase();
  if (/\breit\b/.test(blob)) return 'reit';
  return 'etf';
}

function payloadRows(result) {
  const data = result?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

export function tradesFromKiteResults(results) {
  const trades = [];
  for (const result of Array.isArray(results) ? results : []) {
    if (result?.name !== 'get_trades' || result.ok === false) continue;
    for (const node of payloadRows(result)) {
      const symbol = String(node?.tradingsymbol || node?.symbol || '').trim().toUpperCase();
      const type = String(node?.transaction_type || node?.side || '').trim().toUpperCase();
      const side = type === 'SELL' || type === 'S' ? 'sell' : (type === 'BUY' || type === 'B' ? 'buy' : '');
      const quantity = num(node?.quantity ?? node?.filled_quantity ?? node?.filled);
      const price = num(node?.average_price ?? node?.price);
      const date = isoDate(node?.fill_timestamp || node?.exchange_timestamp || node?.order_timestamp || node?.date);
      if (!symbol || !side || !(quantity > 0) || price == null || !date) continue;
      trades.push({ symbol, side, quantity, price, date });
    }
  }
  return trades;
}

export function corporateActionsFromKiteResults(results) {
  const actions = [];
  for (const result of Array.isArray(results) ? results : []) {
    const name = String(result?.name || '');
    if (!/corporate[_-]?actions?/i.test(name) || result.ok === false) continue;
    for (const node of payloadRows(result)) {
      const symbol = String(node?.tradingsymbol || node?.symbol || '').trim().toUpperCase();
      const type = String(node?.type || node?.actionType || node?.action_type || '').trim().toUpperCase();
      const ratio = num(node?.ratio);
      const date = isoDate(node?.date || node?.ex_date || node?.exDate);
      if (!symbol || !date || !(ratio > 0) || (type !== 'SPLIT' && type !== 'BONUS')) continue;
      actions.push({ symbol, date, type, ratio });
    }
  }
  return actions;
}

function sameQty(left, right) {
  return Math.abs(left - right) <= QTY_EPS;
}

export function buildFifoLots({
  symbol,
  trades = [],
  corporateActions = [],
  asOf = null,
  expectedQuantity = null,
} = {}) {
  const key = String(symbol || '').trim().toUpperCase();
  if (!key) return [];
  const ownTrades = (Array.isArray(trades) ? trades : [])
    .filter((trade) => String(trade?.symbol || '').toUpperCase() === key);
  if (ownTrades.some((trade) => !isoDate(trade.date) || !(num(trade.quantity) > 0) || num(trade.price) == null)) {
    return [];
  }
  const events = [
    ...ownTrades.map((trade, index) => ({
      kind: 'trade',
      date: isoDate(trade.date),
      order: 1,
      index,
      trade,
    })),
    ...(Array.isArray(corporateActions) ? corporateActions : [])
      .filter((action) => String(action?.symbol || '').toUpperCase() === key && isoDate(action.date))
      .map((action, index) => ({
        kind: 'action',
        date: isoDate(action.date),
        order: 0,
        index,
        action,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.index - b.index);

  const lots = [];
  for (const event of events) {
    if (asOf && event.date > asOf) continue;
    if (event.kind === 'action') {
      const ratio = num(event.action.ratio);
      if (!(ratio > 0)) return [];
      if (event.action.type === 'SPLIT') {
        for (const lot of lots) {
          lot.quantity *= ratio;
          lot.price /= ratio;
        }
      } else if (event.action.type === 'BONUS') {
        const openQty = lots.reduce((sum, lot) => sum + lot.quantity, 0);
        const bonusQty = openQty * ratio;
        if (bonusQty > QTY_EPS) {
          lots.push({
            symbol: key,
            quantity: bonusQty,
            price: 0,
            acquiredOn: event.date,
          });
        }
      }
      continue;
    }
    const quantity = num(event.trade.quantity);
    const price = num(event.trade.price);
    if (event.trade.side === 'buy') {
      lots.push({ symbol: key, quantity, price, acquiredOn: event.date });
      continue;
    }
    let left = quantity;
    while (left > QTY_EPS && lots.length) {
      const lot = lots[0];
      const take = Math.min(lot.quantity, left);
      lot.quantity -= take;
      left -= take;
      if (lot.quantity <= QTY_EPS) lots.shift();
    }
    if (left > QTY_EPS) return [];
  }

  const kept = lots
    .filter((lot) => lot.quantity > QTY_EPS)
    .map((lot) => ({
      symbol: lot.symbol,
      quantity: lot.quantity,
      price: lot.price,
      acquiredOn: lot.acquiredOn,
    }));
  const held = kept.reduce((sum, lot) => sum + lot.quantity, 0);
  const expected = num(expectedQuantity);
  if (expected != null && !sameQty(held, expected)) return [];
  return kept;
}

export function lotsForHolding({
  symbol,
  holdingQuantity = null,
  tradebookLots = null,
  kiteResults = null,
  corporateActions = null,
  asOf = null,
} = {}) {
  const key = String(symbol || '').trim().toUpperCase();
  if (Array.isArray(tradebookLots) && tradebookLots.length) {
    const mine = tradebookLots.filter((lot) => String(lot?.symbol || key).toUpperCase() === key && lot?.acquiredOn && num(lot.quantity) > 0);
    const held = mine.reduce((sum, lot) => sum + num(lot.quantity), 0);
    const expected = num(holdingQuantity);
    if (mine.length && (expected == null || sameQty(held, expected))) {
      return mine.map((lot) => ({
        symbol: key,
        quantity: num(lot.quantity),
        price: num(lot.price) ?? 0,
        acquiredOn: isoDate(lot.acquiredOn),
      }));
    }
  }
  if (Array.isArray(kiteResults)) {
    return buildFifoLots({
      symbol: key,
      trades: tradesFromKiteResults(kiteResults),
      corporateActions: corporateActions || corporateActionsFromKiteResults(kiteResults),
      asOf,
      expectedQuantity: holdingQuantity,
    });
  }
  return [];
}

export function holdingPeriodLabel(lots) {
  if (!Array.isArray(lots) || !lots.length) return 'Holding period unknown';
  const dates = lots.map((lot) => lot.acquiredOn).filter(Boolean).sort();
  if (!dates.length) return 'Holding period unknown';
  if (dates.length === 1 || dates[0] === dates[dates.length - 1]) {
    return `Held since ${dates[0]}`;
  }
  return `Oldest open lot held since ${dates[0]}`;
}

export function taxNoteForLots({
  lots,
  asOf,
  instrument = 'equity',
  salePrice = null,
  realizedLongTermGainInr = null,
  rates = EQUITY_DELIVERY,
} = {}) {
  if (!Array.isArray(lots) || !lots.length) return 'Holding period unknown';
  if (instrument === 'etf' || instrument === 'reit') {
    return 'ETF and REIT tax rules: Not available.';
  }
  const price = num(salePrice);
  let cost = 0;
  let qty = 0;
  let shortTerm = false;
  let longTerm = false;
  for (const lot of lots) {
    qty += num(lot.quantity) || 0;
    cost += (num(lot.price) || 0) * (num(lot.quantity) || 0);
    if (isLongTermLot(lot.acquiredOn, asOf, rates)) longTerm = true;
    else shortTerm = true;
  }
  const parts = [holdingPeriodLabel(lots) + '.'];
  if (price != null && qty > 0 && price * qty < cost) {
    parts.push(`This holding is at a loss of ${exemptionLabel(Math.round(cost - price * qty))}.`);
  }
  if (shortTerm) {
    parts.push(`Listed equity held ${rates.holdingMonthsLong} months or less is taxed at ${pct(rates.stcgRate)} short-term.`);
  }
  if (longTerm) {
    parts.push(`Listed equity held longer than ${rates.holdingMonthsLong} months is taxed at ${pct(rates.ltcgRate)} long-term above ${exemptionLabel(rates.ltcgExemptionInr)} a year across all holdings.`);
  }
  const realized = num(realizedLongTermGainInr);
  if (longTerm && realized == null) {
    parts.push('Other long-term gains already booked this year are not known, so the remaining yearly exemption is not known.');
  }
  parts.push(`Tax includes ${pct(rates.cessRate)} cess.`);
  parts.push('Surcharge is not estimated without total income.');
  return parts.join(' ');
}

export function taxBadgeForLots(lots, asOf, rates = EQUITY_DELIVERY) {
  if (!Array.isArray(lots) || !lots.length) return 'Holding period unknown';
  const longTerm = lots.every((lot) => isLongTermLot(lot.acquiredOn, asOf, rates));
  const shortTerm = lots.every((lot) => !isLongTermLot(lot.acquiredOn, asOf, rates));
  if (longTerm) return `Long-term ${pct(rates.ltcgRate)}`;
  if (shortTerm) return `Short-term ${pct(rates.stcgRate)}`;
  return `Mixed ${pct(rates.stcgRate)} / ${pct(rates.ltcgRate)}`;
}

export function taxInfoFromLots(lots, asOf, rates = EQUITY_DELIVERY) {
  if (!Array.isArray(lots) || !lots.length) return null;
  const oldest = [...lots].sort((a, b) => String(a.acquiredOn).localeCompare(String(b.acquiredOn)))[0];
  const longTerm = isLongTermLot(oldest.acquiredOn, asOf, rates);
  const longTermOn = addMonths(oldest.acquiredOn, rates.holdingMonthsLong);
  const daysHeld = Math.max(0, Math.round((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${oldest.acquiredOn}T00:00:00Z`)) / 86400000));
  const daysToLowerTax = longTerm
    ? 0
    : Math.max(0, Math.round((Date.parse(`${longTermOn}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86400000) + 1);
  return {
    isLongTerm: longTerm,
    badge: taxBadgeForLots(lots, asOf, rates),
    tone: longTerm ? 'good' : 'mixed',
    daysHeld,
    daysToLowerTax,
    sentence: taxNoteForLots({ lots, asOf, instrument: 'equity', rates }),
  };
}

export function sectorAverageText(bucket, field = 'avg_total_return_pct') {
  const count = num(bucket?.stock_count);
  const value = num(bucket?.[field]);
  if (count == null || count < 3 || value == null) return 'Not available';
  const sign = field === 'avg_total_return_pct' && value >= 0 ? '+' : (field === 'avg_ann_vol_pct' ? '±' : '');
  return `${sign}${value.toFixed(1)}%`;
}

const LOSS_REPLACEMENTS = [
  [/Profit booking below the cap is off\./gi, 'A sale below the size cap is off.'],
  [/Profit-Booking/g, 'Reduce'],
  [/profit-booking/gi, 'reduce'],
  [/Optional partial profit booking/gi, 'Optional partial sale'],
  [/No profit booking needed/gi, 'No sale needed'],
  [/No profit booking is needed/gi, 'No sale is needed'],
  [/book profit/gi, 'sell'],
  [/profit booking/gi, 'sale'],
  [/Book up/g, 'Reduce up to'],
  [/booking partial profits/gi, 'selling part of the holding'],
];

function rewriteLossText(value) {
  let text = String(value);
  for (const [pattern, replacement] of LOSS_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

export function rewriteLosingPositionCopy(value) {
  if (typeof value === 'string') return rewriteLossText(value);
  if (Array.isArray(value)) return value.map((item) => rewriteLosingPositionCopy(item));
  if (value && typeof value === 'object') {
    const next = Array.isArray(value) ? [] : {};
    for (const [key, item] of Object.entries(value)) {
      next[key] = rewriteLosingPositionCopy(item);
    }
    return next;
  }
  return value;
}

export function positionIsLoss(position) {
  const price = num(position?.currentPrice);
  const average = num(position?.avgBuyPrice);
  return Boolean(position?.owned && price != null && average != null && average > 0 && price < average);
}
