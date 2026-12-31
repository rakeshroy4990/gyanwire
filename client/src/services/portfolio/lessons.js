import { percentText, rupeeWhole } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

const APOSTROPHE = '\u2019';

function exDate(symbol, events) {
  return (events || []).find((event) => (
    String(event?.symbol || '').toUpperCase() === String(symbol || '').toUpperCase()
    && event?.kind === 'ex-dividend'
    && event?.date
  )) || null;
}

function xirrText(value) {
  if (value == null || !Number.isFinite(Number(value))) return '';
  const shown = Number(value);
  const digits = Math.abs(shown - Math.round(shown)) < 0.05 ? 0 : 1;
  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(shown)}%`;
}

function lessonFor(row, { cap, book, events }) {
  const name = row.symbol || row.name || row.id;
  const share = percentText(row.weight);
  const id = row.id;
  if (row.weight > cap) {
    const rest = percentText(Math.max(0, 1 - row.weight));
    return {
      id,
      symbol: row.symbol || '',
      name: row.name || '',
      title: name,
      body: `${name} is ${share} of this book. Your cap is ${percentText(cap)}. Next: open Holdings and look at the other ${rest}.`,
      step: 'holdings',
      stepLabel: 'Open holdings',
      event: null,
    };
  }
  if (book !== 'funds' && row.dividendRupees > 0) {
    const event = exDate(row.symbol, events);
    return {
      id,
      symbol: row.symbol || '',
      name: row.name || '',
      title: name,
      body: `Estimated annual income: ${rupeeWhole(row.dividendRupees)} (${row.dividendBasis || "provider estimate"}). This is not a guaranteed payment or the amount already received.`,
      step: event ? 'calendar' : 'news',
      stepLabel: event ? 'Add the ex-date' : 'Open the news',
      event,
    };
  }
  if (book === 'funds') {
    const rate = xirrText(row.xirr);
    const category = row.category || 'the category';
    const shown = rate || 'not on file';
    return {
      id,
      symbol: '',
      name: row.name || '',
      title: name,
      body: `Your XIRR is ${shown}. That is your return, not the fund${APOSTROPHE}s advertised return. Next: compare it with ${category} on the fund row.`,
      step: 'holdings',
      stepLabel: 'Open the fund row',
      event: null,
    };
  }
  if (row.breakEven != null) {
    return {
      id,
      symbol: row.symbol || '',
      name: row.name || '',
      title: name,
      body: `${name} is down. It needs about ${percentText(row.breakEven)} from here to get back to your average price.`,
      step: 'holdings',
      stepLabel: 'Open holdings',
      event: null,
    };
  }
  return {
    id,
    symbol: row.symbol || '',
    name: row.name || '',
    title: name,
    body: `${name} is ${share} of this book.`,
    step: 'holdings',
    stepLabel: 'Open holdings',
    event: null,
  };
}

/** One lesson per holding, written from that holding’s own number. */
export function lessonsFor(facts, { cap = T.SINGLE_STOCK_OK, events = [], today = new Date().toISOString().slice(0,10) } = {}) {
  return (facts?.rows || []).map((row) => lessonFor(row, { cap, book: facts?.book, events: events.filter(event => event.date >= today) }));
}
