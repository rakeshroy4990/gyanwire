import { assess } from './assess.js';
import { decide } from './decision.js';
import { addLadder, trimLadder } from './ladders.js';
import { sharesForWeightGap } from './metrics.js';
import { BALANCED } from './thresholds.js';

const CALLS = {
  ADD: 'Consider adding',
  HOLD: 'Keep',
  TRIM: 'Consider trimming',
  REVIEW: 'Review',
  EXIT: 'Consider exiting',
};

export function callLabel(call) {
  return CALLS[call] || 'Review';
}

export function buildPlaybook(position, book, context = {}) {
  const thresholds = context.thresholds || BALANCED;
  const view = assess(position, book, context, thresholds);
  const decision = decide({
    weight: view.weight,
    price: position?.price,
    quantity: position?.quantity,
    riskShare: view.riskShare,
    gateFailed: view.quality.assessed ? view.quality.passed === false : null,
    thesisBroken: view.thesisBroken,
    belowStop: view.belowStop,
    score: view.score?.total ?? null,
    priceAboveFvHigh: view.valuation ? position.price > view.valuation.high : null,
    mos: view.valuation?.marginOfSafety ?? null,
    wStar: view.wStar,
    rewardToRisk: view.scenarios?.rewardToRisk ?? null,
    trend: view.trend,
    daysToExit: view.metrics.daysToExit,
    regime: view.regime,
    confidence: view.confidence,
    thresholds,
    previous: context.previous || null,
  });
  const target = decision.rule === 'weight-cap' || decision.rule === 'risk-share-cap'
    ? thresholds.W_CAP
    : (view.wStar ?? thresholds.W_CAP);
  const capShares = view.weight != null && position?.price != null
    ? sharesForWeightGap(view.weight, target, book.portfolioValue, position.price)
    : null;
  const unsizedTrim = decision.call === 'TRIM' && !(capShares > 0);
  let call = unsizedTrim ? 'HOLD' : decision.call;
  let steps;
  if (call === 'TRIM') {
    steps = trimLadder({
      shares: capShares,
      price: position.price,
      closes: context.closes,
      fairValue: view.valuation,
      asOf: book?.asOf,
      tranches: thresholds.TRANCHES,
    });
  } else if (call === 'ADD') {
    const shares = Math.round(((view.wStar - view.weight) * book.portfolioValue) / position.price);
    steps = addLadder({
      shares,
      price: position.price,
      closes: context.closes,
      asOf: book?.asOf,
      tranches: thresholds.TRANCHES,
      regime: view.regime,
    });
    if (!steps.length) call = 'HOLD';
  } else if (call === 'EXIT' && position?.quantity > 0 && position?.price > 0) {
    steps = [{
      n: 1,
      action: 'SELL',
      qty: Math.round(position.quantity),
      approxValue: Math.round(position.quantity * position.price),
      trigger: { type: 'now', value: null },
      window: 'now',
      why: 'The quality gate has failed, the close is under the trailing stop, and the score is under 40.',
      cancelIf: 'Cancel if the score is back at 40 or the close is back above the trailing stop.',
      taxNote: view.tax?.note || 'Tax impact not estimated.',
    }];
  }
  if (!steps || !steps.length) {
    call = call === 'ADD' ? 'HOLD' : call;
    steps = [checkStep(call, book?.asOf, view)];
  }
  if (view.tax?.note && steps.some((step) => step.action === 'SELL')) {
    steps = steps.map((step) => (step.action === 'SELL' ? { ...step, taxNote: view.tax.note } : step));
  }
  return {
    symbol: position?.symbol || '',
    name: position?.name || position?.symbol || '',
    brokerId: book?.brokerId || '',
    asOf: book?.asOf || '',
    call,
    label: callLabel(call),
    confidence: view.confidence,
    summary: summaryFor(call, view, thresholds.W_CAP, unsizedTrim),
    steps,
    reviewOn: addDays(book?.asOf, 30),
    breakTriggers: view.breakTriggers,
    notAssessed: view.notAssessed,
    pillars: view.score?.points || null,
    score: view.score?.total ?? null,
    thresholds,
    detail: view,
    weight: view.weight,
    published: context.published || null,
  };
}

function summaryFor(call, view, cap, unsizedTrim) {
  const weightText = view.weight == null ? 'unknown' : percent(view.weight);
  const capText = percent(cap);
  if (call === 'TRIM') return `Weight is ${weightText} and the cap is ${capText}. Consider trimming the excess.`;
  if (unsizedTrim) {
    return `Weight is ${weightText} and the cap is ${capText}. The excess is under 1 share, so no sell is named. Fair value, quality, and trend were not assessed.`;
  }
  if (call === 'REVIEW') {
    const why = view.quality.failed?.length ? view.quality.failed.join(', ') : 'a thesis break';
    return `Review this holding. The gate flagged ${why}.`;
  }
  if (call === 'EXIT') return 'Consider exiting. The gate has failed, the close is under the trailing stop, and the score is under 40.';
  if (call === 'ADD') {
    const mos = view.valuation ? `${percent(view.valuation.marginOfSafety)} margin of safety` : 'the rules';
    return `Consider adding. Weight is ${weightText}, under the target, with ${mos}.`;
  }
  const dark = ['fair value', 'quality gate', 'trend'].every((item) => view.notAssessed.includes(item));
  const tail = dark ? ' Fair value, quality, and trend were not assessed.' : '';
  return `Weight is ${weightText}, inside the ${capText} cap.${tail}`;
}

function checkStep(call, asOf, view) {
  const reviewOn = addDays(asOf, 30);
  const missing = view.notAssessed.slice(0, 3).join(', ') || 'the next reading';
  return {
    n: 1,
    action: 'CHECK',
    qty: null,
    approxValue: null,
    trigger: { type: 'date', value: reviewOn },
    window: 'on the review date',
    why: call === 'HOLD'
      ? `Weight is inside the cap. An add is not considered until ${missing} are assessed.`
      : 'This call has no share count yet.',
    cancelIf: 'A later reading assesses fair value and the quality gate.',
    taxNote: null,
  };
}

function percent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function addDays(iso, days) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
