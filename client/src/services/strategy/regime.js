import { priceVsAverage } from './trend.js';

/** Green, amber, or red. Any missing series leaves the regime unassessed. */
export function marketRegime(macro) {
  if (!macro) return null;
  const nifty = priceVsAverage(macro.niftyCloses, 200);
  if (nifty == null || macro.vixPercentile == null || !macro.gsecTrend || macro.fii20d == null) return null;
  let stress = 0;
  if (nifty < 0) stress += 1;
  if (macro.vixPercentile > 80) stress += 1;
  if (macro.gsecTrend === 'up') stress += 1;
  if (macro.fii20d < 0) stress += 1;
  if (stress >= 3) return 'red';
  if (stress >= 1) return 'amber';
  return 'green';
}
