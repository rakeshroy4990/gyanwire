export const ANALYST_STALE_DAYS = 90;
export const MIN_ANALYSTS_FOR_BANDS = 3;
/** Plan rule: the add ceiling is the mean divided by 1.10. */
export const ADD_CEILING_DIVISOR = 1.10;

function numberOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/,/g, '').replace(/[^\d.-]/g, '');
  if (!/\d/.test(cleaned)) return null;
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? amount : null;
}

function isoDate(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function newestDate(values) {
  const dates = values.map(isoDate).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : null;
}

export function analystBriefAsOf(brief) {
  if (!brief || typeof brief !== 'object') return null;
  const noteDates = Array.isArray(brief.notes) ? brief.notes.map((note) => note?.date) : [];
  const callDates = Array.isArray(brief.calls) ? brief.calls.map((call) => call?.date) : [];
  return newestDate([brief.asOf, brief.as_of, brief.date, brief.updatedAt, ...noteDates, ...callDates]);
}

function daysBetween(earlier, later) {
  const start = isoDate(earlier);
  const end = isoDate(later);
  if (!start || !end) return null;
  const startMs = Date.parse(`${start}T00:00:00Z`);
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  return Math.round((endMs - startMs) / 86400000);
}

export function analystCountFrom(brief) {
  const raw = brief?.analysts;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const match = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const amount = Number(match[0]);
  return Number.isFinite(amount) ? amount : null;
}

function figure(value, price) {
  if (value == null) return null;
  const amount = numberOf(price);
  return {
    value,
    pctFromToday: amount != null && amount > 0 ? ((value / amount) - 1) * 100 : null,
  };
}

function emptyZones({ figures = null, asOf = null, analystCount = null, stale = false } = {}) {
  return {
    bands: null,
    add: null,
    hold: null,
    review: null,
    state: 'HISTORY_ONLY',
    label: '',
    hideAdd: false,
    stale,
    asOf,
    analystCount,
    figures: figures || { low: null, median: null, mean: null, high: null },
  };
}

function stateForPrice({ price, low, mean, high, addCeiling, hasAddZone }) {
  if (!(price > 0)) return { state: null, label: '' };
  if (high != null && price > high) {
    return { state: 'ABOVE_ALL', label: 'Above all analyst targets' };
  }
  if (price < low) return { state: 'RECHECK', label: 'Recheck' };
  if (hasAddZone && price <= addCeiling) return { state: 'ADD', label: 'Add' };
  if (price <= mean) return { state: 'HOLD', label: 'Hold' };
  return { state: 'REVIEW', label: 'Review valuation' };
}

/**
 * Price zones from dated analyst targets.
 * No targets, a stale date, a missing mean or low, or fewer than 3 analysts: price history only.
 */
export function analystPriceZones({
  brief = null,
  price = null,
  asOf = null,
  overCap = false,
} = {}) {
  const mean = numberOf(brief?.target);
  const median = numberOf(brief?.median);
  const low = numberOf(brief?.low);
  const high = numberOf(brief?.high);
  const analystCount = analystCountFrom(brief);
  const targetAsOf = analystBriefAsOf(brief);
  const today = isoDate(asOf) || new Date().toISOString().slice(0, 10);
  const age = daysBetween(targetAsOf, today);
  const stale = age != null && age > ANALYST_STALE_DAYS;
  const figures = {
    low: figure(low, price),
    median: figure(median, price),
    mean: figure(mean, price),
    high: figure(high, price),
  };

  if (!brief || mean == null || low == null || !targetAsOf || stale) {
    return emptyZones({ figures, asOf: targetAsOf, analystCount, stale });
  }
  if (analystCount == null || analystCount < MIN_ANALYSTS_FOR_BANDS) {
    return emptyZones({ figures, asOf: targetAsOf, analystCount, stale: false });
  }

  const addCeiling = mean / ADD_CEILING_DIVISOR;
  const hasAddZone = low <= addCeiling;
  const add = hasAddZone ? { low, high: addCeiling } : null;
  const hold = hasAddZone
    ? { low: addCeiling, high: mean }
    : { low, high: mean };
  const review = { low: mean, high: high != null && high > mean ? high : mean };
  const priced = stateForPrice({
    price: numberOf(price),
    low,
    mean,
    high,
    addCeiling,
    hasAddZone,
  });
  const hideAdd = Boolean(overCap);
  let state = priced.state;
  let label = priced.label;
  if (hideAdd && state === 'ADD') {
    state = 'HOLD';
    label = 'Hold';
  }

  return {
    bands: { add, hold, review },
    add: hideAdd || state === 'ABOVE_ALL' ? null : add,
    hold,
    review,
    state,
    label,
    hideAdd,
    stale: false,
    asOf: targetAsOf,
    analystCount,
    figures,
  };
}

/**
 * Review level from price history. Independent of the buy price.
 * One year of history uses the 1-year low; a younger listing uses the low since listing.
 */
export function reviewLevelFromHistory({
  low = null,
  historyYears = null,
} = {}) {
  const price = numberOf(low);
  if (!(price > 0)) {
    return { price: null, label: 'Not available' };
  }
  const years = numberOf(historyYears);
  if (years != null && years < 1) {
    return { price, label: 'low since listing' };
  }
  if (years == null) {
    return { price: null, label: 'Not available' };
  }
  return { price, label: '1-year low' };
}
