import { isBank } from './valuation.js';

const LINES = {
  bank: [
    ['GNPA trend', (facts) => facts.gnpaRisingQuarters == null ? null : facts.gnpaRisingQuarters < 3],
    ['credit cost', (facts) => inRange(facts.creditCost, facts.creditCostMin, facts.creditCostMax)],
    ['NIM', (facts) => facts.nimChangeBp == null ? null : Math.abs(facts.nimChangeBp) <= 15],
    ['CASA', (facts) => facts.casaChangeBp == null ? null : facts.casaChangeBp > -200],
    ['CAR', (facts) => facts.car == null ? null : facts.car >= 0.12],
    ['ROA', (facts) => facts.roa == null ? null : facts.roa >= 0.01],
  ],
  it: [
    ['constant-currency revenue', (facts) => facts.revenueGrowthCc == null ? null : facts.revenueGrowthCc >= 0],
    ['margin band', (facts) => facts.marginInBand == null ? null : facts.marginInBand === true],
    ['attrition', (facts) => facts.attritionChangePp == null ? null : facts.attritionChangePp <= 3],
    ['deal wins', (facts) => facts.dealTcvBelowAverage == null ? null : facts.dealTcvBelowAverage === false],
  ],
  fmcg: [
    ['volume growth', (facts) => facts.volumeGrowth == null ? null : facts.volumeGrowth > 0],
    ['gross margin', (facts) => facts.grossMarginGapBp == null ? null : Math.abs(facts.grossMarginGapBp) <= 100],
    ['working capital', (facts) => facts.workingCapitalDaysGap == null ? null : Math.abs(facts.workingCapitalDaysGap) <= 10],
  ],
  other: [
    ['ROCE', (facts) => facts.roce == null || facts.costOfCapital == null ? null : facts.roce >= facts.costOfCapital],
    ['net debt/EBITDA', (facts) => facts.netDebtToEbitda == null ? null : facts.netDebtToEbitda <= 3],
    ['interest cover', (facts) => facts.interestCover == null ? null : facts.interestCover >= 3],
    ['OCF/PAT', (facts) => facts.ocfToPat == null ? null : facts.ocfToPat >= 0.8],
    ['promoter pledge', (facts) => facts.pledge == null ? null : facts.pledge <= 0.10],
  ],
};

export function packFor(sector) {
  const text = String(sector || '');
  if (!text.trim()) return null;
  if (isBank(text)) return 'bank';
  if (/it service|software|information technology|\btechnology\b/i.test(text)) return 'it';
  if (/fmcg|consumer|household/i.test(text)) return 'fmcg';
  return 'other';
}

/** A missing line is skipped. A present failure fails the gate. No evaluated line means not assessed. */
export function qualityGate(sector, facts) {
  const pack = packFor(sector || facts?.sector);
  if (!pack || !facts) return { assessed: false, passed: null, failed: [], skipped: [], pack };
  const failed = [];
  const skipped = [];
  for (const [label, test] of LINES[pack]) {
    const ok = test(facts);
    if (ok == null) skipped.push(label);
    else if (!ok) failed.push(label);
  }
  if (failed.length + (LINES[pack].length - skipped.length - failed.length) === 0) {
    return { assessed: false, passed: null, failed, skipped, pack };
  }
  const evaluated = LINES[pack].length - skipped.length;
  if (!evaluated) return { assessed: false, passed: null, failed, skipped, pack };
  return { assessed: true, passed: failed.length === 0, failed, skipped, pack };
}

function inRange(value, low, high) {
  if (value == null || low == null || high == null) return null;
  return value >= low && value <= high;
}
