import bank from './score-weights/bank.js';
import nbfc from './score-weights/nbfc.js';
import insurer from './score-weights/insurer.js';
import marketServices from './score-weights/market_services.js';
import itSoftware from './score-weights/it_software.js';
import orderDriven from './score-weights/order_driven.js';
import general from './score-weights/general.js';
import assetHeavyServices from './score-weights/asset_heavy_services.js';
import fundOrTrust from './score-weights/fund_or_trust.js';
import unknown from './score-weights/unknown.js';

/** Starting coverage line named by the Deep Analysis score plan. */
export const MIN_SCORE_COVERAGE = 0.6;

const WEIGHTS_BY_TYPE = {
  bank,
  nbfc,
  insurer,
  market_services: marketServices,
  it_software: itSoftware,
  order_driven: orderDriven,
  general,
  asset_heavy_services: assetHeavyServices,
  fund_or_trust: fundOrTrust,
  unknown,
};

export function weightsForBusinessType(businessType) {
  return WEIGHTS_BY_TYPE[businessType] || unknown;
}

export function weightForCheck(businessType, checkId) {
  const weights = weightsForBusinessType(businessType);
  const weight = weights[checkId];
  return typeof weight === 'number' ? weight : null;
}
