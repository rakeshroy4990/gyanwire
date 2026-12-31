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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
}

function newestDate(values) {
  const dates = values.map(isoDate).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : null;
}

export function analystBriefAsOf(brief) {
  if (!brief || typeof brief !== 'object') return null;
  const noteDates = Array.isArray(brief.notes) ? brief.notes.map((note) => note?.date) : [];
  const callDates = Array.isArray(brief.calls) ? brief.calls.map((call) => call?.date) : [];
  const explicit = brief.asOf ?? brief.as_of ?? brief.date;
  if (explicit != null) return isoDate(explicit);
  return newestDate([...noteDates, ...callDates]);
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

function targetValue(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== 'string' || !/^₹?\s*(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:,\d{2})*,\d{3})(?:\.\d+)?$/.test(raw.trim())) return null;
  const value = numberOf(raw);
  return value > 0 ? value : null;
}

export function evaluateAnalystTargets({ brief, asOf } = {}) {
  // The range and analyst count must describe the same cohort as the anchor.
  // A separately sourced median is not validated by Moneycontrol's range/count.
  const separateMedian = Boolean(brief?.medianSource && brief?.targetSource &&
    brief.medianSource !== brief.targetSource);
  const inputs = { mean: brief?.target ?? brief?.mean, median: separateMedian ? null : brief?.median,
    low: brief?.low, high: brief?.high };
  const { mean, median, low, high } = Object.fromEntries(
    Object.entries(inputs).map(([key, raw]) => [key, targetValue(raw)]),
  );
  const date = analystBriefAsOf(brief);
  const age = daysBetween(date, isoDate(asOf) || new Date().toISOString().slice(0, 10));
  const analystCount = analystCountFrom(brief);
  const invalid = Object.entries({ mean, median, low, high }).some(([key, value]) =>
    inputs[key] != null && inputs[key] !== '' && value == null);
  const inverted = [median, mean, high].some(value => low != null && value != null && value < low)
    || [median, mean].some(value => high != null && value != null && value > high);
  const anchor = median ?? mean;
  const reason = invalid || inverted ? 'invalid'
    : anchor == null ? 'missing_target'
    : age == null ? 'undated'
    : age < 0 ? 'future'
    : age > ANALYST_STALE_DAYS ? 'stale'
    : !Number.isInteger(analystCount) || analystCount < MIN_ANALYSTS_FOR_BANDS ? 'low_coverage'
    : null;
  return {
    eligible: reason == null, reason, asOf: date, analystCount, anchor,
    method: median != null ? 'median' : mean != null ? 'mean' : null,
    bandsEligible: reason == null && low != null && mean != null,
    low, high, median, mean, source: brief?.targetSource || null,
    separateMedian: separateMedian ? targetValue(brief?.median) : null,
    separateMedianSource: separateMedian ? brief.medianSource : null,
  };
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
  if (hasAddZone && price - addCeiling <= 1e-9) return { state: 'ADD', label: 'Add' };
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
  const reference = evaluateAnalystTargets({ brief, asOf });
  const { mean, median, low, high, analystCount, asOf: targetAsOf } = reference;
  const stale = reference.reason === 'stale';
  const comparisonPrice = reference.eligible ? price : null;
  const figures = {
    low: figure(low, comparisonPrice),
    median: figure(median, comparisonPrice),
    mean: figure(mean, comparisonPrice),
    high: figure(high, comparisonPrice),
  };

  if (!reference.bandsEligible) {
    return { ...emptyZones({ figures, asOf: targetAsOf, analystCount, stale }), reference };
  }

  const addCeiling = mean / ADD_CEILING_DIVISOR;
  const hasAddZone = low - addCeiling <= 1e-9;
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
    reference,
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
