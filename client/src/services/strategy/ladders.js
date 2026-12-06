import { atr, nearestSupport } from './trend.js';

export function addLadder({ shares, price, closes, asOf, tranches, regime }) {
  const total = regime === 'red' ? Math.round(shares * 0.5) : Math.round(shares);
  if (!(total > 0) || !(price > 0)) return [];
  const lots = allocate(total, tranches);
  const width = atr(closes);
  const support = nearestSupport(closes);
  const second = width != null ? Math.min(price - width, support ?? price - width) : null;
  const third = width != null ? price - 2 * width : null;
  return lots.map((qty, index) => {
    const trigger = addTrigger(index, second, third, asOf);
    return step('BUY', index + 1, qty, price, trigger, buyWhy(index), 'Cancel this buy if a thesis-break trigger fires.');
  });
}

export function trimLadder({ shares, price, closes, fairValue, asOf, tranches, assessments }) {
  const total = Math.round(shares);
  if (!(total > 0) || !(price > 0)) return [];
  const lots = allocate(total, tranches);
  const width = atr(closes);
  const levels = [
    null,
    width != null ? price + 0.5 * width : null,
    fairValue?.base ?? assessments?.valuation?.detail?.mid ?? null,
  ];
  if (lots.length > 3 && fairValue?.high != null) levels.push(fairValue.high);

  const trend = assessments?.trend;
  const valuation = assessments?.valuation;
  const quality = assessments?.quality;
  const intoStrength = trend?.state === 'ready' && trend?.detail?.intoStrength === true;
  const trendUnavailable = trend?.state === 'error';
  const priceAtFair = valuation?.state === 'ready'
    && valuation?.detail?.mid != null
    && price >= valuation.detail.mid;
  const weakSignals = (quality?.verdict === 'fail') || (trend?.verdict === 'downtrend');

  return lots.map((qty, index) => {
    const level = levels[index];
    let trigger;
    let earlyNote = null;
    if (index === 0) {
      trigger = { type: 'now', value: null };
    } else if (index === 1 && intoStrength) {
      trigger = { type: 'now', value: null };
      earlyNote = 'Triggered early: price in strength';
    } else if (index === 2 && priceAtFair) {
      trigger = { type: 'now', value: null };
      earlyNote = 'Triggered early: price at fair value';
    } else if (level != null && !(index === 1 && trendUnavailable)) {
      trigger = { type: 'price>=', value: Math.round(level) };
    } else {
      trigger = { type: 'date', value: addDays(asOf, 14 * index) };
    }

    let why = trimWhy(index, { intoStrength, priceAtFair, trendUnavailable });
    if (index === 0 && weakSignals) {
      why = `${why} Weak signals — consider selling steps 1 and 2 sooner`;
    }
    if (earlyNote) why = `${why} ${earlyNote}`;

    return {
      ...step('SELL', index + 1, qty, price, trigger, why, 'Cancel the remaining sells if settings raise the cap to this weight or higher.'),
      taxNote: 'Tax impact not estimated.',
      earlyNote,
    };
  });
}

function addTrigger(index, second, third, asOf) {
  if (index === 0) return { type: 'now', value: null };
  if (index === 1 && second != null) return { type: 'price<=', value: Math.round(second) };
  if (index === 2 && third != null) return { type: 'price<=', value: Math.round(third) };
  return { type: 'date', value: addDays(asOf, 14 * index) };
}

function buyWhy(index) {
  if (index === 0) return 'First tranche, while the trend still allows it.';
  if (index === 1) return 'Second tranche at one ATR below the price, or the nearest support.';
  return 'Third tranche at two ATR below the price, or 14 days later.';
}

function trimWhy(index, { intoStrength = false, priceAtFair = false, trendUnavailable = false } = {}) {
  if (index === 0) return 'First part of the excess, now.';
  if (index === 1) {
    if (intoStrength) return 'Next part into strength.';
    if (trendUnavailable) return 'Next part on the date. Trend data unavailable — using dates.';
    return 'Next part into strength, or on the date.';
  }
  if (priceAtFair) return 'Last part at fair value.';
  return 'Last part at fair value, or on the date.';
}

function step(action, n, qty, price, trigger, why, cancelIf) {
  return {
    n,
    action,
    qty,
    approxValue: Math.round(qty * price),
    trigger,
    window: trigger.type === 'now' ? 'now' : (trigger.type === 'date' ? `by ${trigger.value}` : 'while the trigger holds'),
    why,
    cancelIf,
    taxNote: null,
  };
}

function allocate(total, weights) {
  const used = (weights && weights.length ? weights : [1]).map((value) => Number(value) || 0);
  const sum = used.reduce((acc, value) => acc + value, 0) || 1;
  const raw = used.map((value) => (total * value) / sum);
  const floors = raw.map((value) => Math.floor(value));
  let left = total - floors.reduce((acc, value) => acc + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - floors[index] }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  const lots = [...floors];
  for (const item of order) {
    if (left <= 0) break;
    lots[item.index] += 1;
    left -= 1;
  }
  return lots.filter((lot) => lot > 0);
}

function addDays(iso, days) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
