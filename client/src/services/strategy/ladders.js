import { atr } from './trend.js';

export function roundTarget(value) {
  if (!(value > 0)) return null;
  if (value >= 5000) return Math.round(value / 10) * 10;
  if (value >= 50) return Math.round(value);
  return Math.round(value * 10) / 10;
}

function minGap(price) {
  if (price >= 5000) return 10;
  if (price >= 50) return 1;
  return 0.1;
}

function priceStep(price, width, span) {
  const floor = price * 0.02;
  if (width != null && width >= floor) return width;
  if (span != null && span >= floor) return span;
  return price * 0.04;
}

/** Sell targets sit strictly above the current price, one step apart. */
export function sellTargets(price, count, { mid = null, high = null, width = null } = {}) {
  const n = Math.max(1, count | 0);
  const gap = minGap(price);
  const span = high != null && high > price ? (high - Math.max(price, mid != null && mid > price ? mid : price)) / 2 : null;
  const step = priceStep(price, width, span);
  const start = mid != null && mid > price + gap ? mid : price + step;
  return ladder(start, step, n, gap, 'up', high);
}

/** Buy targets sit strictly below the current price, one step apart. */
export function buyTargets(price, count, { mid = null, low = null, width = null } = {}) {
  const n = Math.max(1, count | 0);
  const gap = minGap(price);
  const span = low != null && low < price ? (price - low) / 2 : null;
  const step = priceStep(price, width, span);
  const start = mid != null && mid < price - gap ? mid : price - step;
  return ladder(start, step, n, gap, 'down', low);
}

function ladder(start, step, count, gap, direction, anchor) {
  const levels = [];
  let cursor = start;
  for (let i = 0; i < count; i += 1) {
    let raw = i === 0 ? start : cursor;
    if (i === count - 1 && anchor != null) {
      if (direction === 'up' && anchor > raw) raw = anchor;
      if (direction === 'down' && anchor < raw && anchor > 0) raw = anchor;
    }
    let next = roundTarget(raw);
    const prev = levels[levels.length - 1];
    if (prev != null && (direction === 'up' ? next <= prev : next >= prev)) {
      next = roundTarget(direction === 'up' ? prev + Math.max(step, gap) : prev - Math.max(step, gap));
    }
    if (next == null || !(next > 0)) break;
    levels.push(next);
    cursor += direction === 'up' ? step : -step;
  }
  return levels;
}

export function addLadder({ shares, price, closes, asOf, tranches, regime }) {
  void asOf;
  const total = regime === 'red' ? Math.round(shares * 0.5) : Math.round(shares);
  if (!(total > 0) || !(price > 0)) return [];
  const lots = allocate(total, tranches);
  const targets = buyTargets(price, lots.length, { width: atr(closes) });
  return lots.map((qty, index) => {
    const trigger = { type: 'price<=', value: targets[index] };
    return step('BUY', index + 1, qty, price, trigger, buyWhy(index, targets[index]), 'Cancel this buy if a thesis-break trigger fires.');
  });
}

export function trimLadder({ shares, price, closes, fairValue, asOf, tranches, assessments }) {
  const total = Math.round(shares);
  if (!(total > 0) || !(price > 0)) return [];
  const lots = allocate(total, tranches);
  const mid = fairValue?.base ?? assessments?.valuation?.detail?.mid ?? null;
  const high = fairValue?.high ?? assessments?.valuation?.detail?.high ?? null;
  const targets = sellTargets(price, lots.length, { mid, high, width: atr(closes) });

  const trend = assessments?.trend;
  const valuation = assessments?.valuation;
  const quality = assessments?.quality;
  const intoStrength = trend?.state === 'ready' && trend?.detail?.intoStrength === true;
  const trendUnavailable = trend?.state === 'error';
  const priceAtFair = valuation?.state === 'ready'
    && valuation?.detail?.mid != null
    && price >= valuation.detail.mid;
  const weakSignals = (quality?.verdict === 'fail') || (trend?.verdict === 'downtrend');

  void asOf;
  return lots.map((qty, index) => {
    const target = targets[index];
    const trigger = { type: 'price>=', value: target };
    let earlyNote = null;
    if (index === 1 && intoStrength) {
      earlyNote = 'Price is already strong. This slice still waits for a higher target.';
    } else if (index >= 2 && priceAtFair) {
      earlyNote = 'Price is already around fair value. This slice still waits for a richer target.';
    }

    let why = trimWhy(index, target, { intoStrength, priceAtFair, trendUnavailable });
    if (index === 0 && weakSignals) {
      why = `${why} A weak trend or a failed quality check is a reason to keep the higher targets, not to pull them down.`;
    }

    return {
      ...step('SELL', index + 1, qty, price, trigger, why, 'Cancel the remaining sells if settings raise the cap to this weight or higher.'),
      taxNote: 'Tax impact not estimated.',
      earlyNote,
    };
  });
}

function buyWhy(index, target) {
  const at = target != null ? `₹${target}` : 'its target';
  if (index === 0) return `First buy. It waits for ${at}. Later buys wait for lower prices.`;
  if (index === 1) return `Next buy. It waits for ${at}, and it does not move up to the first target.`;
  return `Last buy. It waits for ${at}.`;
}

function trimWhy(index, target, { intoStrength = false, priceAtFair = false, trendUnavailable = false } = {}) {
  const at = target != null ? `₹${target}` : 'its target';
  if (index === 0) return `First part of the extra. It waits for ${at}. Later slices wait for higher prices.`;
  if (index === 1) {
    if (intoStrength) return `Price is already strong. This slice still waits for a higher price, ${at}.`;
    if (trendUnavailable) return `Next part at ${at}. Trend data unavailable — targets use price steps.`;
    return `Next part. It waits for ${at}, and it does not move down to the first target.`;
  }
  if (priceAtFair) return `Price is already around fair value. This slice waits for a richer price, ${at}.`;
  return `Last part. It waits for ${at}.`;
}

function step(action, n, qty, price, trigger, why, cancelIf) {
  return {
    n,
    action,
    qty,
    approxValue: Math.round(qty * price),
    trigger,
    window: trigger.type === 'price>=' || trigger.type === 'price<=' ? `at ₹${trigger.value}` : (trigger.type === 'date' ? `by ${trigger.value}` : 'while the trigger holds'),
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

