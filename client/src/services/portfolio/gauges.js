import { percentText } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

function points(map, id) {
  const value = map?.[id];
  return value == null ? 0 : value;
}

/**
 * Three concentration rows. Each one has a status word, a target, and the points its fix is worth.
 */
export function concentrationGauges(measured, pointMap = {}) {
  if (!measured?.holdings || measured.maxWeight == null) return [];
  const largest = measured.maxWeight;
  const largestStatus = largest >= T.SINGLE_STOCK_WARN ? 'attention' : largest > T.SINGLE_STOCK_OK ? 'ok' : 'good';
  const largestPlain = largest >= T.SINGLE_STOCK_WARN
    ? `Above the 10% line by about ${percentText(largest - T.SINGLE_STOCK_WARN)}`
    : largest > T.SINGLE_STOCK_OK
      ? `Above the 7% target and under the 10% line`
      : `At or under the 7% target`;

  const top5 = measured.top5 ?? 0;
  const topStatus = top5 >= T.TOP5_WARN ? 'attention' : 'good';
  const topPlain = top5 >= T.TOP5_WARN
    ? `Above the 50% line by about ${percentText(top5 - T.TOP5_WARN)}`
    : 'Comfortably below the warning level';

  const breadth = measured.effectiveN;
  const breadthStatus = breadth == null ? 'ok' : breadth >= T.EFFECTIVE_N_GOOD ? 'good' : breadth >= 15 ? 'ok' : 'attention';
  const breadthPlain = breadth == null
    ? 'Not enough holdings to compare'
    : `Your ${measured.holdings} holdings behave like about ${formatCount(breadth)} equal-sized ones`;

  return [
    {
      id: 'largest',
      label: 'Largest holding',
      value: largest,
      display: `${percentText(largest)} (${measured.largestSymbol})`,
      target: T.SINGLE_STOCK_OK,
      limit: T.SINGLE_STOCK_WARN,
      unit: 'ratio',
      status: largestStatus,
      plain: largestPlain,
      pointsAtStake: points(pointMap, 'diversify-thin-book') || points(pointMap, 'trim-oversized'),
      fixId: largestStatus === 'good'
        ? null
        : (pointMap['diversify-thin-book'] ? 'diversify-thin-book' : 'trim-oversized'),
    },
    {
      id: 'top5',
      label: 'Top 5',
      value: top5,
      display: percentText(top5),
      target: T.TOP5_WARN,
      limit: T.TOP5_WARN,
      unit: 'ratio',
      status: topStatus,
      plain: topPlain,
      pointsAtStake: points(pointMap, 'trim-top5'),
      fixId: topStatus === 'good' ? null : 'trim-top5',
    },
    {
      id: 'effective-n',
      label: 'Effective holdings',
      value: breadth,
      display: formatCount(breadth),
      target: T.EFFECTIVE_N_GOOD,
      limit: T.EFFECTIVE_N_GOOD,
      unit: 'count',
      status: breadthStatus,
      plain: breadthPlain,
      pointsAtStake: points(pointMap, 'consolidate-tiny') + points(pointMap, 'add-sectors'),
      fixId: breadthStatus === 'good' ? null : (pointMap['consolidate-tiny'] ? 'consolidate-tiny' : 'add-sectors'),
    },
  ];
}

function formatCount(value) {
  if (value == null || !Number.isFinite(value)) return '';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
