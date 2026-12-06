export function targetWeight({
  nCore,
  sigma,
  targetSigma,
  score,
  dispersion,
  gatePassed,
  cap,
  heavyweight = false,
  idioVol = null,
  medianIdio = null,
} = {}) {
  if (!(nCore > 0) || cap == null) return null;
  const base = 1 / nCore;
  const riskAdj = sigma > 0 && targetSigma > 0 ? clamp(targetSigma / sigma, 0.6, 1.4) : 1;
  let conviction = 1;
  if (gatePassed === false) conviction = 0.5;
  else if (score != null) conviction = clamp(0.5 + 0.75 * (score / 100), 0.5, 1.25);
  if (dispersion != null && dispersion > 0.25) conviction *= 0.85;
  let weightCap = cap;
  const volKnown = idioVol != null && medianIdio != null;
  if (heavyweight && volKnown && idioVol <= medianIdio) weightCap = Math.min(0.12, cap + 0.02);
  const heavyweightSkipped = heavyweight && !volKnown;
  let wStar = clamp(base * riskAdj * conviction, 0, weightCap);
  return { wStar, weightCap, heavyweightSkipped, riskAdj, conviction };
}

export function kellyBound(probability, payoff) {
  if (!(probability > 0) || !(probability < 1) || !(payoff > 0)) return null;
  const q = 1 - probability;
  return Math.max(0, 0.25 * ((probability * payoff - q) / payoff));
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
