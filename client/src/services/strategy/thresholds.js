/** Start values for the position playbook. Presets change cap, add margin, and tranches. */
export const BALANCED = {
  W_CAP: 0.10,
  RISK_SHARE_CAP: 0.20,
  MOS_ADD: 0.15,
  MOS_ADD_RED: 0.05,
  SCORE_ADD: 70,
  SCORE_REVIEW: 50,
  SCORE_EXIT: 40,
  RR_MIN: 2,
  STREET_WINDOW_DAYS: 180,
  METHOD_DISAGREE: 0.35,
  ATR_PERIOD: 14,
  STOP_ATR_MULT: 3,
  TRANCHES: [0.4, 0.3, 0.3],
  DAYS_TO_EXIT_MAX: 3,
  ADV_PARTICIPATION: 0.20,
  HYSTERESIS_POINTS: 5,
  WEIGHT_BAND: 0.01,
  SHRINKAGE: 0.2,
};

export const CONSERVATIVE = {
  ...BALANCED,
  W_CAP: 0.08,
  MOS_ADD: 0.20,
  TRANCHES: [0.25, 0.25, 0.25, 0.25],
};

export const AGGRESSIVE = {
  ...BALANCED,
  W_CAP: 0.12,
  MOS_ADD: 0.10,
  TRANCHES: [0.6, 0.4],
};

export function presetThresholds(name) {
  if (name === 'conservative') return CONSERVATIVE;
  if (name === 'aggressive') return AGGRESSIVE;
  return BALANCED;
}
