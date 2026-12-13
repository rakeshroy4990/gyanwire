import { BALANCED } from './thresholds.js';

/** First matching rule wins. Quality and the analyst target are not delayed by hysteresis. */
export function decide(raw) {
  const input = { thresholds: BALANCED, ...raw };
  const thresholds = input.thresholds;
  if (input.gateFailed === true || input.thesisBroken === true) {
    const exit = input.belowStop === true
      && input.score != null
      && input.score < thresholds.SCORE_EXIT;
    return { call: exit ? 'EXIT' : 'REVIEW', rule: exit ? 'exit' : 'quality-or-thesis' };
  }
  if (input.analystTarget > 0 && input.price > input.analystTarget) {
    return { call: 'REVIEW', rule: 'above-analyst-target' };
  }
  if (addMatches(input)) {
    return finish(input, { call: 'ADD', rule: 'add' });
  }
  return finish(input, { call: 'HOLD', rule: 'fall-through' });
}

function finish(input, result) {
  const previous = input.previous;
  if (!previous?.call || previous.score == null || input.score == null) return result;
  if (previous.call === result.call) return result;
  const moved = Math.abs(input.score - previous.score);
  if (moved < input.thresholds.HYSTERESIS_POINTS) {
    return { call: previous.call, rule: 'hysteresis' };
  }
  return result;
}

function addMatches(input) {
  const thresholds = input.thresholds;
  const margin = thresholds.MOS_ADD + (input.regime === 'red' ? thresholds.MOS_ADD_RED : 0);
  if (input.gateFailed !== false) return false;
  if (input.score == null || input.score < thresholds.SCORE_ADD) return false;
  if (input.mos == null || input.mos < margin) return false;
  if (input.weight == null || input.wStar == null) return false;
  if (input.weight >= input.wStar - thresholds.WEIGHT_BAND) return false;
  if (input.rewardToRisk == null || input.rewardToRisk < thresholds.RR_MIN) return false;
  if (!input.trend || input.trend === 'downtrend') return false;
  if (input.daysToExit == null || input.daysToExit > thresholds.DAYS_TO_EXIT_MAX) return false;
  if (input.confidence === 'low') return false;
  return true;
}
