/**
 * Prior co-movement used only when 1-year sector index history is absent.
 * Replaced as soon as a correlation is supplied for the pair.
 * Off-diagonal default is 0.55. Same-sector correlation is 1.
 */
const PAIRS = {
  'Financial Services|Healthcare': 0.28,
  'Financial Services|Information Technology': 0.32,
  'Financial Services|Fast Moving Consumer Goods': 0.34,
  'Financial Services|Telecommunication': 0.4,
  'Financial Services|Consumer Durables': 0.4,
  'Financial Services|Chemicals': 0.4,
  'Financial Services|Consumer Services': 0.42,
  'Financial Services|Power': 0.45,
  'Financial Services|Realty': 0.48,
  'Financial Services|Oil, Gas & Consumable Fuels': 0.5,
  'Financial Services|Services': 0.5,
  'Financial Services|Construction Materials': 0.5,
  'Financial Services|Automobile and Auto Components': 0.52,
  'Financial Services|Metals & Mining': 0.55,
  'Financial Services|Capital Goods': 0.58,
  'Financial Services|Construction': 0.62,
  'Healthcare|Information Technology': 0.3,
  'Healthcare|Oil, Gas & Consumable Fuels': 0.25,
  'Healthcare|Metals & Mining': 0.3,
  'Information Technology|Metals & Mining': 0.3,
  'Fast Moving Consumer Goods|Metals & Mining': 0.28,
};

const DEFAULT_CORR = 0.55;

export function priorCorrelation(left, right) {
  if (left === right) return 1;
  return PAIRS[`${left}|${right}`] ?? PAIRS[`${right}|${left}`] ?? DEFAULT_CORR;
}

export function portfolioCorrelation(sector, sectorWeights) {
  const held = sectorWeights.filter((row) => row.weight > 0);
  const total = held.reduce((sum, row) => sum + row.weight, 0);
  if (!total) return DEFAULT_CORR;
  return held.reduce((sum, row) => sum + row.weight * priorCorrelation(sector, row.id), 0) / total;
}
