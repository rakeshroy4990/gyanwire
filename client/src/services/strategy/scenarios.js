export function scenarioSet({ eps, multipleLow, multipleBase, multipleHigh, price, qualityPassed, revisionsUp, revisionsDown, regime } = {}) {
  if (!(eps > 0) || !(multipleBase > 0) || !(price > 0)) return null;
  const bear = eps * (multipleLow > 0 ? multipleLow : multipleBase * 0.8);
  const base = eps * multipleBase;
  const bull = eps * (multipleHigh > 0 ? multipleHigh : multipleBase * 1.2);
  let bullP = 0.25;
  let bearP = 0.25;
  if (qualityPassed === true) { bullP += 0.05; bearP -= 0.05; }
  if (qualityPassed === false) { bullP -= 0.05; bearP += 0.05; }
  if ((revisionsUp || 0) > (revisionsDown || 0)) { bullP += 0.05; bearP -= 0.05; }
  if ((revisionsDown || 0) > (revisionsUp || 0)) { bullP -= 0.05; bearP += 0.05; }
  if (regime === 'red') { bullP -= 0.05; bearP += 0.05; }
  bullP = clamp(bullP, 0.05, 0.6);
  bearP = clamp(bearP, 0.05, 0.6);
  const baseP = 1 - bullP - bearP;
  const expected = bullP * bull + baseP * base + bearP * bear;
  const downside = Math.max(0, (price - bear) / price);
  const upside = Math.max(0, (Math.max(bull, base) - price) / price);
  return {
    bull,
    base,
    bear,
    probabilities: { bull: bullP, base: baseP, bear: bearP },
    expectedReturn: (expected - price) / price,
    downside,
    rewardToRisk: downside > 0 ? upside / downside : null,
  };
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
