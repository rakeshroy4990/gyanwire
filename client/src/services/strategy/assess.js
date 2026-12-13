import { daysToExit, positionWeight, riskShares } from './metrics.js';
import { marketRegime } from './regime.js';
import { scenarioSet } from './scenarios.js';
import { flowPoints, growthPoints, healthScore, newsPoints, qualityPoints, trendPoints, valuationPoints } from './score.js';
import { kellyBound, targetWeight } from './sizing.js';
import { flowRead } from './flows.js';
import { newsSignal } from './news.js';
import { qualityGate } from './quality.js';
import {
  annualisedVol,
  atrPercent,
  chandelierStop,
  drawdownFromHigh,
  priceVsAverage,
  relativeStrength,
  trendState,
} from './trend.js';
import { triangulate } from './valuation.js';
import { estimateSaleTax } from './tax.js';

const GAPS = [
  ['fairValue', 'fair value'],
  ['quality', 'quality gate'],
  ['trend', 'trend'],
  ['flows', 'flows'],
  ['news', 'news'],
  ['scenarios', 'scenarios'],
  ['regime', 'regime'],
  ['riskShare', 'risk share'],
  ['score', 'health score'],
  ['daysToExit', 'days to exit'],
  ['tax', 'tax'],
];

export function assess(position, book, context, thresholds) {
  const weight = positionWeight(position, book?.portfolioValue);
  const closes = context.closes;
  const facts = context.fundamentals || null;
  const valuation = triangulate({
    targets: context.targets,
    fundamentals: facts,
    price: position?.price,
    asOf: book?.asOf,
  });
  const quality = facts ? qualityGate(facts.sector || position?.sector, facts) : { assessed: false, passed: null, failed: [], skipped: [] };
  const trend = trendState(closes);
  const flows = flowRead(context.ownership);
  const news = Array.isArray(context.headlines) ? newsSignal(context.headlines, book?.asOf) : null;
  const regime = marketRegime(context.macro);
  const exitDays = daysToExit(position?.quantity, context.avgDailyVolume);
  const scenarios = scenarioSet({
    ...(facts || {}),
    price: position?.price,
    qualityPassed: quality.assessed ? quality.passed : null,
    regime,
  });
  const series = context.returns || null;
  let riskShare = null;
  if (series && position?.symbol && series[position.symbol]) {
    const weights = {};
    for (const row of book?.positions || []) {
      const rowWeight = positionWeight(row, book.portfolioValue);
      if (rowWeight != null) weights[row.symbol] = rowWeight;
    }
    const shares = riskShares(series, weights, thresholds.SHRINKAGE);
    if (shares[position.symbol] != null) riskShare = shares[position.symbol];
  }
  const pillars = {
    valuation: valuationPoints(valuation?.marginOfSafety, valuation?.lowConfidence),
    quality: quality.assessed ? qualityPoints(quality.passed) : null,
    growth: growthPoints(facts),
    trend: trendPoints(trend),
    flows: flowPoints(flows?.score),
    news: news ? newsPoints(news.signal) : null,
  };
  const score = healthScore(pillars);
  const vols = (book?.positions || [])
    .map((row) => annualisedVol(context.returns?.[row.symbol]))
    .filter((value) => value != null);
  const targetSigma = median(vols);
  const sigma = annualisedVol(context.returns?.[position?.symbol]);
  const sizing = targetWeight({
    nCore: (book?.positions || []).filter((row) => row.value > 0).length,
    sigma,
    targetSigma,
    score: score?.total ?? null,
    dispersion: valuation?.dispersion ?? null,
    gatePassed: quality.assessed ? quality.passed : null,
    cap: context.nameCap != null && Number.isFinite(Number(context.nameCap))
      ? Number(context.nameCap)
      : thresholds.W_CAP,
    heavyweight: context.heavyweight === true,
    idioVol: sigma,
    medianIdio: targetSigma,
  });
  let wStar = sizing?.wStar ?? null;
  const winChance = scenarios ? scenarios.probabilities.bull + scenarios.probabilities.base : null;
  const payoff = scenarios?.downside > 0 ? (scenarios.rewardToRisk) : null;
  const kelly = kellyBound(winChance, payoff);
  if (wStar != null && kelly != null) wStar = Math.min(wStar, kelly);
  const tax = Array.isArray(context.lots)
    ? estimateSaleTax(context.lots, position?.quantity, position?.price, book?.asOf)
    : null;
  const stop = chandelierStop(closes, thresholds.STOP_ATR_MULT, thresholds.ATR_PERIOD);
  const belowStop = stop != null && position?.price != null ? position.price < stop : null;
  const assessed = {
    fairValue: Boolean(valuation),
    quality: quality.assessed,
    trend: Boolean(trend),
    flows: Boolean(flows),
    news: Boolean(news),
    scenarios: Boolean(scenarios),
    regime: Boolean(regime),
    riskShare: riskShare != null,
    score: Boolean(score),
    daysToExit: exitDays != null,
    tax: Boolean(tax && tax.tax != null),
  };
  const count = Object.values(assessed).filter(Boolean).length;
  let confidence = count >= 5 ? 'high' : count >= 3 ? 'medium' : 'low';
  if (valuation?.lowConfidence) confidence = 'low';
  const breakTriggers = breakLines(facts, quality);
  return {
    weight,
    valuation,
    quality,
    trend,
    flows,
    news,
    scenarios,
    regime,
    riskShare,
    score,
    sizing,
    wStar,
    tax,
    metrics: {
      atrPercent: atrPercent(closes),
      drawdown: drawdownFromHigh(closes),
      priceVs200: priceVsAverage(closes, 200),
      relativeStrength: relativeStrength(closes, context.macro?.niftyCloses),
      daysToExit: exitDays,
      stop,
      vol: sigma,
    },
    belowStop,
    confidence,
    notAssessed: GAPS.filter(([key]) => !assessed[key]).map(([, label]) => label),
    breakTriggers,
    thesisBroken: context.thesisBroken === true,
  };
}

function breakLines(facts, quality) {
  if (!facts) return [];
  if (quality.pack === 'bank') {
    return ['GNPA rises for two further quarters', 'CASA falls more than 200 bp year on year', 'Close below the trailing stop'];
  }
  return ['A quality-gate line fails', 'Close below the trailing stop'];
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
