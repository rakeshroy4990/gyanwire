/**
 * Pure view-model mapper for the action-first holdings card.
 * No I/O. Pass `today` (YYYY-MM-DD) as the second argument.
 */
import { buyTargets, sellTargets } from '../../services/strategy/ladders.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function asNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Accept either a percent (11.6) or a ratio (0.116). */
function asPercent(value) {
  const exact = percentPoints(value);
  if (exact == null) return null;
  return roundDigits(exact, 1);
}

function percentPoints(value) {
  const n = asNumber(value);
  if (n == null) return null;
  return n <= 1 ? n * 100 : n;
}

function roundDigits(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * One decimal is enough until that rounding hides a weight that is still over the line.
 * 12.04% and a 12% line must stay comparable, or the card treats a real trim as not above the line.
 */
function presentLine(weightRaw, capRaw) {
  const weightExact = percentPoints(weightRaw);
  const capExact = percentPoints(capRaw);
  const above = weightExact != null && capExact != null && weightExact > capExact + 1e-9;
  let digits = 1;
  if (above) {
    while (digits < 4 && !(roundDigits(weightExact, digits) > roundDigits(capExact, digits))) {
      digits += 1;
    }
  }
  return {
    weightNow: weightExact == null ? null : roundDigits(weightExact, above ? digits : 1),
    weightCap: capExact == null ? null : roundDigits(capExact, above ? digits : 1),
  };
}

function parseIso(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function formatDayMonth(iso) {
  const ms = parseIso(iso);
  if (ms == null) return iso;
  const date = new Date(ms);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

function readTrigger(step) {
  const raw = step?.raw || {};
  if (raw.trigger && typeof raw.trigger === 'object') return raw.trigger;
  const when = raw.when ?? step?.whenRaw;
  if (when && typeof when === 'object') return when;
  if (when === 'now' || when === 'today') return { type: 'now', value: null };
  if (typeof when === 'string' && /^\d{4}-\d{2}-\d{2}/.test(when)) {
    return { type: 'date', value: when.slice(0, 10) };
  }
  return { type: 'now', value: null };
}

function noteClaimsStrength(note) {
  return /triggered early: price in strength|already strong/i.test(note || '');
}

function noteClaimsFair(note) {
  return /triggered early: price at fair value|already around fair value/i.test(note || '');
}

function sliceNote(index, { side, strong, fair, weak, targetLabel }) {
  const at = targetLabel || 'its target';
  if (side === 'buy') {
    if (index === 0) return `First buy. It waits for ${at}. Later buys wait for lower prices.`;
    if (index === 1) return `Next buy. It waits for ${at}, and it does not move up to the first target.`;
    return `Last buy. It waits for ${at}.`;
  }
  if (index === 0) {
    const base = `First part of the extra. It waits for ${at}. Later slices wait for higher prices.`;
    if (weak) return `${base} A weak trend is a reason to keep those higher prices, not to pull them down.`;
    return base;
  }
  if (strong) return `Price is already strong. This slice still waits for a higher price, ${at}.`;
  if (fair) return `Price is already around fair value. This slice waits for a richer price, ${at}.`;
  if (index === 1) return `Next part. It waits for ${at}, and it does not move down to the first target.`;
  return `Last part. It waits for ${at}.`;
}

function explicitTarget(step) {
  const trigger = readTrigger(step);
  if ((trigger.type === 'price>=' || trigger.type === 'price<=') && Number(trigger.value) > 0) {
    return Number(trigger.value);
  }
  return null;
}

function targetsFor(steps, price, side, valuation) {
  const explicit = steps.map(explicitTarget);
  const ordered = price > 0 && explicit.length > 0 && explicit.every((value, index) => {
    if (!(value > 0)) return false;
    if (side === 'sell' && value <= price) return false;
    if (side === 'buy' && value >= price) return false;
    if (index > 0 && side === 'sell' && value <= explicit[index - 1]) return false;
    if (index > 0 && side === 'buy' && value >= explicit[index - 1]) return false;
    return true;
  });
  if (ordered) return explicit;
  const mid = asNumber(valuation?.detail?.mid ?? valuation?.base);
  const high = asNumber(valuation?.detail?.high ?? valuation?.high);
  const low = asNumber(valuation?.detail?.low ?? valuation?.low);
  if (!(price > 0)) return steps.map(() => null);
  return side === 'buy'
    ? buyTargets(price, steps.length, { mid, low })
    : sellTargets(price, steps.length, { mid, high });
}

function readShares(step) {
  return asNumber(step?.shares ?? step?.qty);
}

function readAmount(step) {
  return asNumber(step?.amount ?? step?.approxValue);
}

function normalizeSteps(rawSteps, wanted) {
  if (!Array.isArray(rawSteps)) return [];
  return rawSteps
    .filter((step) => {
      if (!step) return false;
      const action = step.action ? String(step.action).toUpperCase() : 'SELL';
      if (action !== wanted) return false;
      return readShares(step) != null;
    })
    .map((step, index) => ({
      raw: step,
      n: asNumber(step.n) ?? index + 1,
      shares: readShares(step),
      amount: readAmount(step),
      whenRaw: step.when ?? step.trigger ?? step.window,
      note: step.note ?? step.why ?? null,
      done: step.done === true || step.state === 'done',
      cancelIf: step.cancelIf || null,
    }));
}

function analystsFrom(holding) {
  const ratings = holding?.ratings
    || holding?.published?.ratings
    || holding?.playbook?.published?.ratings
    || null;
  if (!Array.isArray(ratings) || ratings.length === 0) return null;
  let positive = 0;
  let sell = 0;
  let total = 0;
  let any = false;
  for (const row of ratings) {
    const name = String(row?.name || '').trim();
    const count = asNumber(row?.value ?? row?.count);
    if (!name || count == null) continue;
    any = true;
    total += count;
    if (/^buy$/i.test(name) || /^outperform$/i.test(name)) positive += count;
    if (/sell|underperform/i.test(name)) sell += count;
  }
  if (!any) return null;
  return { positive, sell, total };
}

const CALL_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function stanceLabel(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (key === 'sell' || key === 'reduce' || key === 'underperform' || key === 'underweight') return 'Sell';
  if (key === 'hold' || key === 'neutral') return 'Hold';
  if (key === 'buy' || key === 'accumulate' || key === 'outperform' || key === 'overweight') return 'Buy';
  return String(raw || '').trim();
}

function callDate(raw) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw || '').trim());
  if (!match) return '';
  const month = CALL_MONTHS[Number(match[2]) - 1];
  if (!month) return '';
  return `${Number(match[3])} ${month} ${match[1]}`;
}

/** ISO day used only to order calls. A blank date sorts after every dated call. */
function callSortDate(raw) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw || '').trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}` : '';
}

/** "Anand Rathi" and "AnandRathi" are one house. A private-wealth desk stays separate. */
function houseKey(name) {
  return name.toLowerCase().replace(/\s+/g, '');
}

/** A dated note replaces an older note, including one with no date. A missing date does not replace a dated note. */
function newerDatedCall(next, prev) {
  if (next && !prev) return true;
  if (!next || !prev) return false;
  return next > prev;
}

function monthsBefore(today, months) {
  const stamp = callSortDate(today) || '';
  if (!stamp) return '';
  const date = new Date(`${stamp}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date.toISOString().slice(0, 10);
}

function recentHouseRows(rows, today) {
  if (!Array.isArray(rows)) return [];
  const cutoff = monthsBefore(today, 12);
  return rows.filter((row) => {
    const day = callSortDate(row?.date);
    return Boolean(day) && (!cutoff || day >= cutoff);
  });
}

/** Latest named target per house, newest date first. A sell and its lower target stay on the list. */
function namedCallsFrom(holding, today) {
  const rows = recentHouseRows(holding?.published?.calls || holding?.calls || [], today);
  if (!rows.length) return [];
  const best = new Map();
  for (const row of rows) {
    const name = String(row?.name || '').trim();
    const target = asNumber(row?.target);
    if (!name || !(target > 0)) continue;
    const sortDate = callSortDate(row?.date);
    const key = houseKey(name);
    const kept = best.get(key);
    if (kept && !newerDatedCall(sortDate, kept.sortDate)) continue;
    best.set(key, {
      name,
      stance: stanceLabel(row?.stance),
      target,
      date: callDate(row?.date),
      sortDate,
    });
  }
  const calls = [...best.values()];
  calls.sort((left, right) => {
    if (left.sortDate !== right.sortDate) {
      if (!left.sortDate) return 1;
      if (!right.sortDate) return -1;
      return right.sortDate < left.sortDate ? -1 : 1;
    }
    return left.name.localeCompare(right.name);
  });
  return calls.map(({ sortDate, ...call }) => call);
}

function checkState(ready) {
  return ready ? 'ready' : 'missing';
}

function readChecks(holding) {
  const detail = holding?.detail || holding?.playbook?.detail || {};
  const explicit = holding?.checks;
  if (explicit) {
    return {
      tax: explicit.tax === 'ready' ? 'ready' : 'missing',
      fair: explicit.fair === 'ready' ? 'ready' : 'missing',
      quality: explicit.quality === 'ready' ? 'ready' : 'missing',
      trend: explicit.trend === 'ready' ? 'ready' : 'missing',
    };
  }
  const taxNote = detail.tax?.note || holding?.tax?.note || null;
  const taxReady = detail.tax != null
    && taxNote
    && taxNote !== 'Tax impact not estimated.';
  const fairReady = detail.valuation != null || holding?.fair != null || holding?.valuation != null;
  const qualityReady = detail.quality?.assessed === true || holding?.quality?.assessed === true;
  const trendReady = detail.trend != null || (holding?.trend != null && holding.trend !== '');
  const notAssessed = holding?.notAssessed || holding?.playbook?.notAssessed || [];
  return {
    tax: checkState(taxReady),
    fair: checkState(fairReady && !notAssessed.includes('fair value')),
    quality: checkState(qualityReady && !notAssessed.includes('quality gate')),
    trend: checkState(trendReady && !notAssessed.includes('trend')),
  };
}

function statusFrom(holding, sellSteps, buySteps) {
  const call = String(holding?.call || holding?.playbook?.call || '').toUpperCase();
  const rule = holding?.rule || holding?.playbook?.rule || '';
  if (call === 'REVIEW' || rule === 'above-analyst-target' || rule === 'quality-or-thesis') return 'review';
  if (rule === 'weight-cap' || rule === 'risk-share-cap') return 'ok';
  if (call === 'TRIM' && sellSteps.length) return 'trim';
  if (call === 'ADD' && buySteps.length) return 'add';
  return 'ok';
}

function positionValueOf(shares, price, value) {
  if (value != null && value > 0) return value;
  if (shares != null && price != null && shares > 0 && price > 0) return shares * price;
  return null;
}

function bookValue(weightPercent, positionValue) {
  if (!(weightPercent > 0) || !(positionValue > 0)) return null;
  return positionValue / (weightPercent / 100);
}

/** What the open slice changes, if cash from it stays in the book. */
function sliceEffect(weightNow, shares, price, value, sold, amount) {
  const positionValue = positionValueOf(shares, price, value);
  const book = bookValue(weightNow, positionValue);
  if (book == null || !(sold > 0) || !(price > 0)) return null;
  const leftValue = Math.max(0, positionValue - sold * price);
  return {
    shares: sold,
    amount: amount ?? Math.round(sold * price),
    weightAfter: Math.round((leftValue / book) * 1000) / 10,
    sharesLeft: shares != null ? Math.max(0, Math.round(shares - sold)) : null,
  };
}

/** Shares of room under the cap, or shares sitting above it. */
function weightGap(weightNow, weightCap, shares, price, value, { round = 'floor' } = {}) {
  if (weightNow == null || weightCap == null || !(price > 0)) return null;
  const positionValue = positionValueOf(shares, price, value);
  const book = bookValue(weightNow, positionValue);
  if (book == null) return null;
  const gapValue = book * Math.abs(weightCap - weightNow) / 100;
  if (!(gapValue > 0)) return null;
  const count = round === 'floor' ? Math.floor(gapValue / price) : Math.round(gapValue / price);
  if (!(count > 0)) return null;
  return { shares: count, amount: Math.round(gapValue) };
}

function readAnalystTarget(holding, today) {
  const published = holding?.published || holding?.playbook?.published || null;
  if (!published) return null;
  const median = asNumber(published.median);
  const mean = asNumber(published.target);
  if (median > 0) return { price: median, kind: 'median' };
  if (mean > 0) return { price: mean, kind: 'mean' };
  return null;
}

function readQuality(live) {
  const quality = live?.quality;
  if (quality?.state === 'loading') return { state: 'loading' };
  if (!quality || quality.state !== 'ready' || !quality.verdict) return { state: 'missing' };
  return { state: 'ready', verdict: quality.verdict, score: asNumber(quality.detail?.score) };
}

function rupeeLabel(value) {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function oneDecimal(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function qualitySentence(quality) {
  const score = quality.score != null ? ` (${quality.score}/100)` : '';
  if (quality.verdict === 'pass') return `Quality passes${score}.`;
  if (quality.verdict === 'watch') return `Quality is on watch${score}.`;
  if (quality.verdict === 'fail') return `Quality fails${score}.`;
  return null;
}

function targetSentence(price, target) {
  if (!target) return null;
  const kind = target.kind === 'mean' ? 'mean' : 'median';
  const label = rupeeLabel(target.price);
  if (!(price > 0)) return `The analysts' ${kind} target is ${label}.`;
  if (price > target.price) return `The price is above the analysts' ${kind} target of ${label}.`;
  const up = ((target.price - price) / price) * 100;
  return `The analysts' ${kind} target is ${label}, ${oneDecimal(up)}% above the price.`;
}

/** The size judgment. A fixed share of the book is not an input. */
function sizeStory({ name, weightNow, price, quality, target }) {
  const headline = weightNow != null ? `${name} is ${weightNow}% of your book` : name;
  const targetBit = targetSentence(price, target);
  const above = Boolean(target && price > 0 && price > target.price);
  if (quality.state === 'loading') {
    return {
      headline,
      subline: targetBit
        ? `Checking the quality score. ${targetBit}`
        : 'Checking the quality score and the analysts\' target.',
      stance: above ? 'look' : 'wait',
    };
  }
  const qualityBit = quality.state === 'ready' ? qualitySentence(quality) : null;
  const fail = quality.verdict === 'fail';
  const watch = quality.verdict === 'watch';
  const pass = quality.verdict === 'pass';
  if (fail || watch || above) {
    const bits = [qualityBit, targetBit].filter(Boolean);
    if (!qualityBit) bits.push('The quality score is not in yet.');
    if (!targetBit) bits.push('The analysts\' target is not in yet.');
    return { headline, subline: bits.join(' '), stance: 'look' };
  }
  if (pass && targetBit) {
    return { headline, subline: `${qualityBit} ${targetBit} Nothing to trim.`, stance: 'keep' };
  }
  if (!qualityBit && !targetBit) {
    return {
      headline,
      subline: 'This size waits on the quality score and the analysts\' target.',
      stance: 'wait',
    };
  }
  if (!qualityBit) {
    return { headline, subline: `${targetBit} The quality score is not in yet.`, stance: 'wait' };
  }
  return { headline, subline: `${qualityBit} The analysts' target is not in yet.`, stance: 'wait' };
}

function footnoteFrom(holding, sellSteps, weightNow) {
  if (holding?.footnote) return holding.footnote;
  const cancel = sellSteps.find((step) => step.cancelIf)?.cancelIf;
  if (cancel && /cap/i.test(cancel) && weightNow != null) {
    return `Plan cancels itself if you raise the line to ${weightNow}% or higher.`;
  }
  if (cancel) {
    const prefix = ['Cancel', ' if:'].join('');
    const remaining = ['Cancel the remaining sells', ' if'].join('');
    return cancel
      .replace(new RegExp(`^${prefix}\\s*`, 'i'), '')
      .replace(new RegExp(`^${remaining}\\s*`, 'i'), 'Plan cancels itself if ');
  }
  return null;
}

/**
 * @param {object} holding existing holding / playbook row
 * @param {string} today YYYY-MM-DD
 * @param {{ valuation?: object, quality?: object, trend?: object }|null} [assessments]
 */
export function toActionViewModel(holding, today, assessments = null) {
  if (!holding || !today) {
    return {
      ticker: '',
      status: 'ok',
      headline: null,
      subline: null,
      weightNow: null,
      weightCap: null,
      heavyweight: false,
      benchWeight: null,
      benchLabel: null,
      weightAfter: null,
      steps: [],
      position: { shares: null, avg: null, price: null, gain: null, gainPct: null, value: null },
      analysts: null,
      calls: [],
      tax: 'missing',
      afterSlice: null,
      room: null,
      assessments: assessments || { valuation: null, quality: null, trend: null },
      footnote: null,
      reviewOn: null,
      reviewLabel: null,
      spanWeeks: null,
      keptShares: null,
      name: '',
    };
  }

  const ticker = holding.ticker || holding.symbol || holding.playbook?.symbol || '';
  const name = holding.name || holding.playbook?.name || ticker;
  const capRaw = holding.cap ?? holding.weightCap ?? holding.playbook?.nameCap ?? holding.playbook?.thresholds?.W_CAP;
  const presented = presentLine(holding.weight ?? holding.playbook?.weight, capRaw);
  const weightNow = presented.weightNow;
  const weightCap = presented.weightCap;
  const heavyweight = holding.heavyweight === true || holding.playbook?.heavyweight === true;
  const benchWeight = asPercent(holding.benchWeight ?? holding.playbook?.benchWeight);
  const benchLabel = holding.benchLabel || holding.playbook?.benchLabel || null;
  const rawSteps = holding.steps || holding.playbook?.steps || [];
  const sellSteps = normalizeSteps(rawSteps, 'SELL');
  const buySteps = normalizeSteps(rawSteps, 'BUY');

  const status = statusFrom(holding, sellSteps, buySteps);
  const side = status === 'add' ? 'buy' : 'sell';
  const stepsForUi = status === 'trim' ? sellSteps : (status === 'add' ? buySteps : []);

  const shares = asNumber(holding.shares ?? holding.quantity ?? holding.position?.quantity);
  const avg = asNumber(holding.avg ?? holding.averagePrice ?? holding.position?.averagePrice);
  const price = asNumber(holding.price ?? holding.position?.price);
  const value = asNumber(holding.value) ?? (shares != null && price != null ? shares * price : null);
  const gain = shares != null && avg != null && price != null ? (price - avg) * shares : null;
  const gainPct = gain != null && avg > 0 ? ((price - avg) / avg) * 100 : null;

  const checks = readChecks(holding);
  const live = assessments || holding.assessments || null;
  const trendReady = live?.trend?.state === 'ready';
  const valuationReady = live?.valuation?.state === 'ready';
  const intoStrength = trendReady && live.trend.detail?.intoStrength === true;
  const atFair = valuationReady
    && live.valuation.detail?.mid != null
    && price != null
    && price >= live.valuation.detail.mid;
  const weak = live?.quality?.verdict === 'fail' || live?.trend?.verdict === 'downtrend';
  const reviewOn = holding.reviewOn || holding.playbook?.reviewOn || null;
  const reviewLabel = reviewOn ? formatDayMonth(reviewOn) : null;
  const targets = targetsFor(stepsForUi, price, side, live?.valuation);

  let sawNext = false;
  const paced = stepsForUi.map((step, index) => {
    let state;
    if (step.done) state = 'done';
    else if (!sawNext) {
      state = 'next';
      sawNext = true;
    } else state = 'later';

    const target = targets[index] ?? null;
    const targetLabel = target != null ? `₹${Math.round(target).toLocaleString('en-IN')}` : null;
    const when = targetLabel ? `At ${targetLabel}` : 'At the next price';
    const strong = index === 1 && (trendReady ? intoStrength : noteClaimsStrength(step.note));
    const fair = index >= 2 && (valuationReady ? atFair : noteClaimsFair(step.note));
    const amount = target != null ? Math.round(step.shares * target) : (step.amount ?? (price != null ? Math.round(step.shares * price) : null));
    const note = sliceNote(index, { side, strong, fair, weak, targetLabel });

    return {
      n: step.n,
      shares: step.shares,
      amount,
      target,
      when,
      note,
      state,
    };
  });

  const totalShares = paced.reduce((sum, step) => sum + (step.shares || 0), 0);
  const displayName = name || ticker || 'This holding';
  const keptShares = shares != null && totalShares > 0 && shares > totalShares ? shares - totalShares : null;
  const priceCount = paced.length;

  const story = sizeStory({
    name: displayName,
    weightNow,
    price,
    quality: readQuality(live),
    target: readAnalystTarget(holding, today),
  });
  let headline = story.headline;
  let subline = story.subline;
  let shownStatus = story.stance === 'look' ? 'review' : 'ok';
  let shownSteps = [];
  let shownPlan = null;
  if (story.stance === 'keep' && status === 'add' && totalShares > 0) {
    shownStatus = 'add';
    shownSteps = paced;
    shownPlan = 'buy';
    subline = `${story.subline.replace(/ Nothing to trim\.$/, '')} The plan buys ${totalShares} shares at ${priceCount} ${priceCount === 1 ? 'price' : 'prices'}, one price at a time.`;
  }

  const weightAfter = weightNow;
  const openSlice = paced.find((step) => step.state === 'next') || null;
  const effect = openSlice && side === 'sell'
    ? sliceEffect(weightNow, shares, price, value, openSlice.shares, openSlice.amount)
    : null;
  const afterSlice = shownPlan === 'buy' ? null : (effect && shownSteps.length ? { ...effect, target: openSlice.target } : null);
  const room = null;

  let footnote = shownStatus === 'trim' ? footnoteFrom(holding, sellSteps, weightNow) : null;
  if (live?.trend?.state === 'error' && status === 'trim') {
    footnote = footnote
      ? `${footnote} Trend data unavailable — targets use price steps.`
      : 'Trend data unavailable — targets use price steps.';
  }

  return {
    ticker,
    name: displayName,
    status: shownStatus,
    tone: story.stance,
    headline,
    subline,
    weightNow,
    weightCap,
    heavyweight,
    benchWeight,
    benchLabel,
    weightAfter,
    plan: shownPlan,
    steps: shownSteps,
    position: { shares, avg, price, gain, gainPct, value },
    keptShares,
    spanWeeks: null,
    analysts: analystsFrom(holding),
    calls: namedCallsFrom(holding, today),
    tax: checks.tax,
    afterSlice,
    room,
    assessments: {
      valuation: live?.valuation || null,
      quality: live?.quality || null,
      trend: live?.trend || null,
    },
    footnote,
    reviewOn,
    reviewLabel,
  };
}
