/** Listed-equity rates for transfers on or after 23 July 2024. Confirm with the Income Tax Department before relying on a figure. */
export const TAX = {
  stcgRate: 0.2,
  ltcgRate: 0.125,
  ltcgExemption: 125_000,
  longMonths: 12,
  asOf: '2024-07-23',
  note: 'Listed equity with STT paid. Long-term gains above ₹1.25 lakh are taxed at 12.5%. Short-term gains are taxed at 20%.',
};

export const COVERAGE_MIN = 0.9;
export const GROUP_FLAG = 0.15;
export const DRIFT_BAND = 0.03;
export const TURNOVER_CAP = 0.1;
export const MIN_TRADE_RUPEES = 1000;
export const MIN_TRADE_WEIGHT = 0.0025;
export const MISSING_BENCH = 0.02;
export const GAP_MIN = 0.02;
export const MAX_NEW_SECTOR = 0.05;
export const NAME_CAP = 0.1;
export const HEAVYWEIGHT_CAP = 0.12;
export const HEAVYWEIGHT_BENCH = 0.05;
export const WATCH_ACTIVE = 0.05;
export const WATCH_RATIO = 1.3;
export const UNDER_RATIO = 0.5;
export const CLUSTER_CORR = 0.6;
export const SHOCK_COST = 0.15;

export const TILT_BAND = {
  conservative: 0.03,
  balanced: 0.05,
  aggressive: 0.08,
};

export const LIMIT_ADD = {
  conservative: 0.05,
  balanced: 0.08,
  aggressive: 0.12,
};

export const LIMIT_CAP = {
  conservative: 0.35,
  balanced: 0.4,
  aggressive: 0.5,
};

export const PILLAR_WEIGHTS = [
  ['names', 15],
  ['sectors', 30],
  ['clusters', 20],
  ['macroStyle', 20],
  ['groups', 15],
];

export const GRADE_BANDS = [
  [80, 'Well diversified'],
  [60, 'Reasonable, some tilts'],
  [40, 'Concentrated'],
  [0, 'Highly concentrated'],
];

export const COSTS = {
  sttSell: 0.001,
  slippage: 0.0005,
  other: 0.0003,
  brokerage: 0,
};

export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function roundTo(value, places = 0) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}
