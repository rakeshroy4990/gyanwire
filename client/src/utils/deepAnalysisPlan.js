/**
 * Plain-English Investment Strategy Engine for Deep Analysis.
 *
 * Turns raw historical price numbers, trend averages, volatility, market mood,
 * tax-lot holding days, and the user's actual position into:
 *  - A clear Good / Mixed / Be Careful verdict
 *  - A concrete Buy / Add / Hold / Trim / Sell / Avoid action
 *  - Exact rupee amount ranges and approximate share counts
 *  - Step-by-step price zones and cancellation rules
 *  - Everyday-language explanations with zero finance jargon
 */

import {
  applyRatingCaps,
  buildBuyStrategyChecks,
} from './deepAnalysisBuyChecks.js';
import { MIN_SCORE_COVERAGE, weightForCheck, weightsForBusinessType } from './deepAnalysisScoreWeights.js';
import { scoreLabel } from './deepAnalysisScoreLabel.js';
import { scoreCompanyMetric } from './deepAnalysisMetricScore.js';
import { limitedHealth } from './deepAnalysisLimitedResearch.js';
import { buildFinancialGrowth } from './deepAnalysisGrowth.js';
import { rankStanding } from './deepAnalysisStanding.js';
import { buildPeerUniverse } from './deepAnalysisPeerUniverse.js';
import { peerSwitchDecision, peerSwitchScenario } from './deepAnalysisPeerSwitch.js';
import { applyDecisionToPlan, decidePosition } from './deepAnalysisDecision.js';
import { analystPriceZones, reviewLevelFromHistory } from './deepAnalysisZones.js';
import {
  actionAdviceBlocked,
  blockPlanActionAdvice,
  buildStockInput,
  holdingWithAdjustedAverage,
  priceToFiledBook,
  stockWithAdjustedPrices,
  companyMetric,
} from './deepAnalysisStockInput.js';
import {
  applyBusinessScorecard,
  businessTypeFromStock,
} from './deepAnalysisBusinessType.js';
import {
  SHARPE_RISK_FREE_RATE_PCT,
  availableHistoryReturn,
  benchmarkComparison,
  comparisonSentence,
  requestedWindowReturn,
  sharpeLabel,
  windowCoversYears,
} from './deepAnalysisReturns.js';
import { EQUITY_DELIVERY } from '../services/strategy/taxRates.js';
import {
  lotsForHolding,
  positionIsLoss,
  rewriteLosingPositionCopy,
  taxBadgeForLots,
  taxInfoFromLots,
  taxInstrumentFromStock,
  taxNoteForLots,
} from './deepAnalysisTax.js';

const RISK_PROFILES = {
  careful: {
    id: 'careful',
    label: 'Careful & Steady',
    maxSinglePct: 8,
    coreMinPct: 3.5,
    coreMaxPct: 6,
    mixedMaxPct: 3,
    defaultCashShare: 0.08,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    maxSinglePct: 12,
    coreMinPct: 5,
    coreMaxPct: 9.5,
    mixedMaxPct: 4.5,
    defaultCashShare: 0.12,
  },
  growth: {
    id: 'growth',
    label: 'Growth-Focused',
    maxSinglePct: 16,
    coreMinPct: 7,
    coreMaxPct: 13,
    mixedMaxPct: 6,
    defaultCashShare: 0.16,
  },
};

export const RISK_STYLE_OPTIONS = Object.values(RISK_PROFILES);

const SAFETY_TASTE = {
  careful: { volStart: 12, volMult: 1.8, ddStart: 15, ddMult: 1.1 },
  balanced: { volStart: 16, volMult: 1.45, ddStart: 20, ddMult: 0.85 },
  growth: { volStart: 22, volMult: 1.1, ddStart: 28, ddMult: 0.6 },
};

const VERDICT_TASTE = {
  careful: { goodMin: 70, cautionBelow: 50, safetyMin: 50 },
  balanced: { goodMin: 64, cautionBelow: 45, safetyMin: null },
  growth: { goodMin: 58, cautionBelow: 40, safetyMin: null },
};

function tasteId(riskStyle) {
  return RISK_PROFILES[riskStyle] ? riskStyle : 'balanced';
}

function num(value, fallback = null) {
  if (value == null || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const RATING_SECTION_DEFS = [
  { id: 'growth', label: 'Growth', checkIds: ['growth', 'recentGrowth', 'salesGrowth', 'revenueGrowth', 'ccGrowth', 'nii', 'loanDepositGrowth', 'aumGrowth', 'premiumGrowth', 'orderBook', 'orderInflow', 'bookToBill'] },
  { id: 'finance', label: 'Finance', checkIds: ['profitability', 'earningsQuality', 'financialHealth', 'balanceSheet', 'nim', 'roa', 'gnpa', 'nnpa', 'cet1', 'casa', 'costToIncome', 'roe', 'operatingMargin', 'ebitMargin', 'ebitdaMargin', 'roce', 'debtEquity', 'interestCover', 'workingCapitalDays', 'cashConversion', 'cashFlow', 'creditCost', 'capitalRatio', 'borrowingMix', 'solvency', 'vnbMargin', 'persistency', 'dealWins', 'attrition', 'volumeDriver', 'clientConcentration', 'occupancy', 'leaseAdjustedDebt', 'receivableDays', 'ownership'] },
  { id: 'price', label: 'Price & risk', checkIds: ['trend', 'safety', 'reward', 'timing'] },
  { id: 'value', label: 'Value', checkIds: ['valuation'] },
  { id: 'standing', label: 'Standing', checkIds: ['peerRank'] },
];

function checkIsUsed(check) {
  if (!check || check.score == null) return false;
  if (check.status === 'missing' || check.status === 'stale') return false;
  if (check.hasData === false) return false;
  return true;
}

function checkIsApplicable(check) {
  if (!check) return false;
  if (check.id === 'peerRank' && check.rankEligible === false) return false;
  return true;
}

export function coverageOf(checks = []) {
  const applicable = (checks || []).filter(checkIsApplicable);
  const used = applicable.filter(checkIsUsed);
  return {
    coverageUsed: used.length,
    coverageApplicable: applicable.length,
    coverageLabel: `${used.length} / ${applicable.length}`,
    coverageRatio: applicable.length ? used.length / applicable.length : 0,
  };
}

function weightedFactors(checks, weightOf) {
  const factors = (checks || []).filter(checkIsUsed).flatMap(check => {
    const weight = weightOf(check.id);
    return weight == null ? [] : [{
      id: check.id, title: check.title, score: check.score, weight,
      evidence: check.headlineValue || check.statusLabel, period: check.period,
      provisional: Boolean(check.provisional), meaning: check.plainMeaning,
    }];
  });
  const weightTotal = factors.reduce((sum, factor) => sum + factor.weight, 0);
  if (!weightTotal) return null;
  const rawScore = factors.reduce((sum, factor) => sum + factor.score * factor.weight, 0) / weightTotal;
  return {
    rawScore,
    factors: factors.map(factor => ({
      ...factor, weightPct: 100 * factor.weight / weightTotal,
      points: factor.score * factor.weight / weightTotal,
    })),
  };
}

function weightedScore(checks, businessType) {
  const breakdown = weightedFactors(checks, id => weightForCheck(businessType, id));
  return breakdown ? clamp(Math.round(breakdown.rawScore), 1, 99) : null;
}

function overallScoreBreakdown(checks, businessType, score, provisional) {
  if (score == null) return null;
  const breakdown = weightedFactors(checks, id => weightForCheck(businessType, id));
  if (!breakdown) return null;
  const beforeCap = clamp(Math.round(breakdown.rawScore), 1, 99);
  const cap = applyRatingCaps(100, checks);
  return {
    kind: provisional ? 'provisional' : 'verified', score, businessType,
    beforeCap, cap: cap < 100 ? cap : null,
    capReason: cap < 100 ? 'Valuation missing or scored below 45/100; maximum overall score is 70.' : null,
    stages: [{ label: 'Industry-specific checks', share: 100, score: beforeCap, ...breakdown }],
    missing: checks.filter(check => checkIsApplicable(check) && !checkIsUsed(check)).map(check => check.title),
  };
}

export function groupHealthChecksIntoSections(checks = [], businessType = 'general') {
  const byId = new Map((checks || []).map((check) => [check?.id, check]));
  return RATING_SECTION_DEFS
    .map((def) => {
      const sectionChecks = def.checkIds.map((id) => byId.get(id)).filter(Boolean);
      if (!sectionChecks.length) return null;
      const coverage = coverageOf(sectionChecks);
      const enough = coverage.coverageRatio >= MIN_SCORE_COVERAGE;
      const rawScore = weightedScore(sectionChecks, businessType);
      const score = enough ? rawScore : null;
      const labeled = scoreLabel(score);
      const reportedChecks = sectionChecks.filter((check) => check.status === 'ok' && check.hasData);
      let labelText = labeled.label;
      if (def.id === 'standing' && coverage.coverageApplicable === 0) {
        labelText = 'Needs at least 3 comparable peers';
      } else if (score == null && reportedChecks.length > 0 && reportedChecks.length === coverage.coverageApplicable) {
        labelText = 'Too few scored checks';
      }
      return {
        id: def.id,
        label: def.label,
        score,
        hasData: score != null,
        tone: labeled.tone,
        labelText,
        provisional: sectionChecks.some(check => check.provisional && checkIsUsed(check)),
        ...coverage,
        reportedChecksCount: reportedChecks.length,
        hasUnscoredReportedChecks: reportedChecks.some((check) => check.score == null),
        checks: sectionChecks,
      };
    })
    .filter(Boolean);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/** Rounds a share price cleanly for NSE limit orders. */
export function roundPrice(value) {
  const n = num(value);
  if (n == null || n <= 0) return null;
  if (n >= 5000) return Math.round(n / 10) * 10;
  if (n >= 500) return Math.round(n / 5) * 5;
  if (n >= 50) return Math.round(n);
  return Math.round(n * 10) / 10;
}

export const MIN_BUY_PROFIT_PCT = 10;

export function priceTick(price) {
  const n = num(price, 0);
  if (n >= 5000) return 10;
  if (n >= 500) return 5;
  if (n >= 50) return 1;
  return 0.5;
}

/** Floors a price to the NSE tick so a 10% profit ceiling cannot round up through the line. */
export function floorPriceTick(value) {
  const n = num(value);
  if (n == null || n <= 0) return null;
  const tick = priceTick(n);
  return Math.round(Math.floor((n + 1e-9) / tick) * tick * 10) / 10;
}

/** Highest buy price that still leaves at least `minProfitPct` up to the sell line. */
export function buyCeilingForMinProfit(sellLine, minProfitPct = MIN_BUY_PROFIT_PCT) {
  const sell = num(sellLine);
  if (!(sell > 0)) return null;
  return floorPriceTick(sell / (1 + minProfitPct / 100));
}

/**
 * Buy range whose top still leaves at least 10% profit to the sell line.
 * Returns null when even the published low cannot clear that profit.
 */
export function profitBuyBand({ low = null, high = null, sellLine, currentPrice = null } = {}) {
  const ceiling = buyCeilingForMinProfit(sellLine);
  if (!(ceiling > 0)) return null;
  const publishedHigh = num(high);
  const capped = publishedHigh != null ? Math.min(publishedHigh, ceiling) : ceiling;
  const buyHigh = floorPriceTick(capped);
  if (!(buyHigh > 0)) return null;
  let buyLow = num(low);
  const live = num(currentPrice);
  if (buyLow != null && buyLow > buyHigh) {
    if (!(live > 0 && live <= buyHigh)) return null;
    buyLow = live;
  } else if (live > 0 && live <= buyHigh && (buyLow == null || live < buyLow)) {
    buyLow = live;
  }
  return {
    buyLow: buyLow != null && buyLow > 0 ? buyLow : null,
    buyHigh,
    ceiling,
  };
}

function tradeRupees(value) {
  const rounded = roundRupees(value);
  return rounded === 1 ? 0 : rounded;
}

/** Rounds rupee investment amounts to clean, human-friendly bands. */
export function roundRupees(value) {
  const n = num(value, 0);
  if (n <= 0) return 0;
  if (n >= 200000) return Math.round(n / 5000) * 5000;
  if (n >= 50000) return Math.round(n / 1000) * 1000;
  if (n >= 10000) return Math.round(n / 500) * 500;
  if (n >= 1000) return Math.round(n / 100) * 100;
  return Math.round(n / 50) * 50 || Math.round(n);
}

export function formatInrPlain(value) {
  const n = num(value);
  if (n == null) return '—';
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(n))}`;
}

export function formatPricePlain(value) {
  const n = num(value);
  if (n == null) return '—';
  const hasPaise = Math.abs(n - Math.round(n)) > 0.001;
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(n)}`;
}

/** One buy-range label for the analyst card, price-zone tiles, ladder, and next steps. */
export function formatPriceRange(low, high) {
  const hi = num(high);
  const lo = num(low);
  if (!(hi > 0)) return '';
  if (!(lo > 0) || lo >= hi) return `At or under ${formatPricePlain(hi)}`;
  return `${formatPricePlain(lo)}–${formatPricePlain(hi)}`;
}

function formatHeatPlain(value) {
  const n = num(value);
  if (n == null) return '—';
  return (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

function resolveHistoryWindow(stock, yearsRequested) {
  const days = num(stock?.trading_days, 0);
  if (days > 0) {
    const years = days / 252;
    if (years < 0.95) {
      const months = Math.max(1, Math.round(days / 21));
      return {
        years: Math.round(years * 10) / 10,
        label: `${months} month${months === 1 ? '' : 's'}`,
        exampleYears: null,
      };
    }
    const rounded = Math.round(years * 10) / 10;
    const whole = Math.abs(rounded - Math.round(rounded)) < 0.05;
    const shown = whole ? Math.round(rounded) : rounded;
    return {
      years: shown,
      label: `${shown} year${shown === 1 ? '' : 's'}`,
      exampleYears: Math.min(5, Math.max(1, Math.floor(years))),
    };
  }
  if (stock?.start_date && stock?.end_date) {
    const start = Date.parse(String(stock.start_date).slice(0, 10));
    const end = Date.parse(String(stock.end_date).slice(0, 10));
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const inferredDays = Math.max(1, Math.round(((end - start) / 86400000) * (252 / 365)));
      return resolveHistoryWindow({ trading_days: inferredDays }, yearsRequested);
    }
  }
  return {
    years: null,
    label: 'available price history',
    exampleYears: null,
  };
}

export function formatSharesLabel(minShares, maxShares) {
  const lo = Math.max(0, Math.round(num(minShares, 0)));
  const hi = Math.max(lo, Math.round(num(maxShares, lo)));
  if (hi <= 0) return 'Less than 1 share at today’s price';
  if (lo === hi) return lo === 1 ? 'about 1 share' : `about ${lo.toLocaleString('en-IN')} shares`;
  return `about ${lo.toLocaleString('en-IN')}–${hi.toLocaleString('en-IN')} shares`;
}

export function translateDataSource(source, stock = null) {
  if (stock?.historyIdentity === 'Same issuer, matched by ISIN') return 'Saved history for the same issuer (ISIN matched)';
  switch (String(source || '').toUpperCase()) {
    case 'DUCKDB_LAKE':
      return 'Practice sample data (not real market prices)';
    case 'DUCKDB_YAHOO_CACHE':
      return 'Saved NSE/BSE market history';
    case 'DUCKDB_YAHOO_CACHE_STALE':
      return stock?.provenance?.origin === 'VERIFIED_MARKET' && stock?.end_date && stock?.marketSession?.latestCompletedSession
        && String(stock.end_date).slice(0, 10) === stock.marketSession.latestCompletedSession
        ? 'Cached verified market history' : 'Older cached market history';
    case 'YAHOO_LIVE':
      return 'NSE/BSE market history';
    default:
      return 'Market price history';
  }
}

export function translateMarketRegime(regimeCode) {
  switch (String(regimeCode || '').toUpperCase()) {
    case 'BULL_RISK_ON':
      return {
        label: 'Healthy & Rising',
        tone: 'good',
        shortNote: 'Most stocks are trending up. Normal step-by-step buying works well.',
        buyMultiplier: 1.0,
      };
    case 'BEAR_RISK_OFF':
      return {
        label: 'Weak & Cautious',
        tone: 'caution',
        shortNote: 'Many stocks are falling. Keep new buys smaller and spread them over more weeks.',
        buyMultiplier: 0.7,
      };
    case 'CRISIS':
      return {
        label: 'High Fear / Sharp Fall',
        tone: 'caution',
        shortNote: 'Market swings are very sharp right now. Protect cash and buy only in small pieces.',
        buyMultiplier: 0.5,
      };
    default:
      return {
        label: 'Mixed / Sideways',
        tone: 'mixed',
        shortNote: 'The market is selective right now. Stick to strong companies and buy on mild dips.',
        buyMultiplier: 0.9,
      };
  }
}

export function translateScoreStance(hysteresisState) {
  switch (String(hysteresisState || '').toUpperCase()) {
    case 'ENTER':
      return { label: 'Ready to buy', tone: 'good' };
    case 'HOLD':
      return { label: 'Keep holding', tone: 'good' };
    case 'EXIT':
      return { label: 'Review & consider selling', tone: 'caution' };
    case 'WATCH':
    default:
      return { label: 'Keep on watchlist', tone: 'mixed' };
  }
}

export function translateFactorStrength(zScore) {
  const z = num(zScore);
  if (z == null) return { label: 'Factor evidence needed', tone: 'mixed' };
  if (z >= 0.8) return { label: 'Very strong', tone: 'good' };
  if (z >= 0.2) return { label: 'Above average', tone: 'good' };
  if (z >= -0.3) return { label: 'Average', tone: 'mixed' };
  if (z >= -0.8) return { label: 'Below average', tone: 'caution' };
  return { label: 'Weak', tone: 'caution' };
}

export function translateTaxBucket(lot, asOf = null) {
  if (!lot) {
    return {
      isLongTerm: false,
      badge: 'Holding period unknown',
      tone: 'mixed',
      daysHeld: null,
      daysToLowerTax: null,
      sentence: 'Holding period unknown',
    };
  }
  const acquiredOn = lot.acquiredOn || lot.lots?.[0]?.acquiredOn;
  if (!acquiredOn) {
    return {
      isLongTerm: false,
      badge: 'Holding period unknown',
      tone: 'mixed',
      daysHeld: null,
      daysToLowerTax: null,
      sentence: 'Holding period unknown',
    };
  }
  const day = asOf || new Date().toISOString().slice(0, 10);
  const lots = Array.isArray(lot.lots) && lot.lots.length
    ? lot.lots
    : [{ symbol: lot.symbol, quantity: lot.quantity || 1, price: lot.price || 0, acquiredOn }];
  return taxInfoFromLots(lots, day, EQUITY_DELIVERY);
}

export function computeGrowthProjection(initialInr, yearlyReturnPct, years) {
  const start = num(initialInr, 0);
  const rate = num(yearlyReturnPct);
  const yrs = Math.max(1, num(years, 5));
  if (!(start > 0) || rate == null) return null;
  const endValue = start * Math.pow(1 + rate / 100, yrs);
  if (!Number.isFinite(endValue)) return null;
  return {
    startInr: Math.round(start),
    endInr: Math.round(endValue),
    profitInr: Math.round(endValue - start),
    years: yrs,
  };
}

function parseTradeTime(row) {
  const raw = row?.trade_date ?? row?.date;
  if (raw == null || raw === '') return null;
  const parsed = Date.parse(String(raw).slice(0, 10));
  return Number.isFinite(parsed) ? parsed : null;
}

function oneYearRangeWindow(recentSeries) {
  const times = recentSeries.map(parseTradeTime).filter((t) => t != null);
  if (!times.length) {
    return recentSeries.slice(0, Math.min(252, recentSeries.length));
  }
  const latest = Math.max(...times);
  const cutoff = latest - 364 * 86400000;
  return recentSeries.filter((row) => {
    const t = parseTradeTime(row);
    return t != null && t >= cutoff;
  });
}

function resolveOneYearAverage(stock) {
  const reported = num(stock?.sma252, null);
  if (reported > 0) return reported;
  const series = stock?.recentSeries;
  if (!Array.isArray(series) || series.length < 252) return null;
  const closes = series
    .slice(0, 252)
    .map((row) => num(row?.raw_close ?? row?.split_adj_close ?? row?.close))
    .filter((v) => v != null && v > 0);
  if (closes.length < 252) return null;
  return closes.reduce((sum, value) => sum + value, 0) / closes.length;
}

function deriveRecentStats(recentSeries, currentPrice) {
  if (!Array.isArray(recentSeries) || recentSeries.length < 2) {
    return {
      recent1mPct: null,
      recent3mPct: null,
      recent1yPct: null,
      high52w: null,
      low52w: null,
      avgDailyMovePct: 1.8,
    };
  }
  // Backend sends recentSeries ordered newest-first (DESC)
  const closes = recentSeries
    .map((r) => num(r?.raw_close ?? r?.split_adj_close ?? r?.close))
    .filter((v) => v != null && v > 0);
  if (closes.length < 2) {
    return {
      recent1mPct: null,
      recent3mPct: null,
      recent1yPct: null,
      high52w: null,
      low52w: null,
      avgDailyMovePct: 1.8,
    };
  }
  const latest = closes[0];
  const pctFrom = (idx) => {
    const past = closes[Math.min(idx, closes.length - 1)];
    if (!(past > 0)) return null;
    return Math.round(((latest - past) / past) * 1000) / 10;
  };
  const window = oneYearRangeWindow(recentSeries);
  const highs = [];
  const lows = [];
  let rangedDays = 0;
  for (const row of window) {
    const close = num(row?.raw_close ?? row?.split_adj_close ?? row?.close);
    const high = num(row?.raw_high ?? row?.high);
    const low = num(row?.raw_low ?? row?.low);
    if (high != null && high > 0) highs.push(high);
    if (low != null && low > 0) lows.push(low);
    if (close > 0 && high > 0 && low > 0
      && (Math.abs(high - close) >= 0.011 || Math.abs(low - close) >= 0.011)) {
      rangedDays += 1;
    }
  }
  const hasDailyRange = rangedDays > 0 && highs.length > 0 && lows.length > 0;
  const high52w = hasDailyRange ? Math.max(...highs) : null;
  const low52w = hasDailyRange ? Math.min(...lows) : null;

  let moveSum = 0;
  let moveCount = 0;
  for (let i = 0; i < Math.min(20, closes.length - 1); i += 1) {
    const diff = Math.abs(closes[i] - closes[i + 1]) / closes[i + 1];
    if (Number.isFinite(diff)) {
      moveSum += diff * 100;
      moveCount += 1;
    }
  }
  const avgDailyMovePct = moveCount > 0 ? clamp(moveSum / moveCount, 0.7, 5.0) : 1.8;

  return {
    recent1mPct: closes.length > 21 ? pctFrom(21) : null,
    recent3mPct: closes.length > 63 ? pctFrom(63) : null,
    recent1yPct: closes.length > 200 ? pctFrom(Math.min(251, closes.length - 1)) : null,
    high52w,
    low52w,
    avgDailyMovePct: Math.round(avgDailyMovePct * 10) / 10,
  };
}

function buildHealthChecks({
  stock,
  currentPrice,
  history,
  recent,
  scoreRow,
  riskStyle = 'balanced',
}) {
  const yearsRequested = Math.max(1, Math.round(num(stock?.yearsRequested, 10)));
  const windowReturn = requestedWindowReturn({
    yearsRequested,
    firstAdjClose: stock?.first_tr_close,
    lastAdjClose: stock?.last_tr_close,
    startDate: stock?.start_date,
    endDate: stock?.end_date,
    tradingDays: stock?.trading_days,
    reportedReturnPct: stock?.cagrPct,
  });
  const actualCagr = availableHistoryReturn({
    firstAdjClose: stock?.first_tr_close, lastAdjClose: stock?.last_tr_close,
    startDate: stock?.start_date, endDate: stock?.end_date, tradingDays: stock?.trading_days,
    reportedReturnPct: stock?.availableHistoryCagrPct,
  });
  const cagr = windowReturn.returnPct ?? actualCagr;
  const comparison = benchmarkComparison({
    yearsRequested,
    stockReturnPct: cagr,
    stockStart: stock?.start_date,
    stockEnd: stock?.end_date,
    niftyReturnPct: stock?.nifty50ReturnPct,
    niftyStart: stock?.nifty50StartDate,
    niftyEnd: stock?.nifty50EndDate,
    sectorIndexReturnPct: stock?.sectorIndexReturnPct,
    sectorIndexLabel: stock?.sectorIndexLabel,
    sectorStart: stock?.sectorIndexStartDate,
    sectorEnd: stock?.sectorIndexEndDate,
  });
  const returnWindowCovered = windowCoversYears(stock?.start_date, stock?.end_date, yearsRequested);
  const vol = num(stock?.annualizedVolPct);
  const maxDd = num(stock?.maxDrawdownPct); // negative percentage e.g. -32.4
  const rsi = num(stock?.rsi14);
  const latestClose = Array.isArray(stock?.recentSeries) && stock.recentSeries.length
    ? num(stock.recentSeries[0]?.raw_close ?? stock.recentSeries[0]?.split_adj_close ?? stock.recentSeries[0]?.close, 0)
    : 0;
  const effectivePrice = stock?.marketSession ? currentPrice : (currentPrice > 0 ? currentPrice : latestClose);
  const sma50 = num(stock?.sma50, null);
  const sma200 = resolveOneYearAverage(stock);
  const historyYears = num(stock?.trading_days) != null ? num(stock.trading_days) / 252 : null;
  const shortHistory = historyYears != null && historyYears < 1;
  const hasOneYearAverage = sma200 > 0 && !shortHistory;
  const hasTrendData = effectivePrice > 0 && (sma50 > 0 || hasOneYearAverage);
  // A live short sample can describe observed fluctuations, but cannot establish long-term safety.
  const enoughRiskHistory = !stock?.marketSession || (num(stock.trading_days, 0) >= 200
    && Date.parse(stock.end_date) - Date.parse(stock.start_date) >= 350 * 86400000);
  const sharpeRiskFreeRatePct = num(stock?.sharpeRiskFreeRatePct, SHARPE_RISK_FREE_RATE_PCT);
  const partialSharpe = !returnWindowCovered && actualCagr != null && vol > 0
    ? (actualCagr - sharpeRiskFreeRatePct) / vol : null;
  const sharpe = returnWindowCovered ? num(stock?.sharpeVsRf65) : partialSharpe;
  const sharpeText = partialSharpe != null
    ? `Sharpe ratio ${partialSharpe.toFixed(2)}, using a ${sharpeRiskFreeRatePct}% risk-free rate over the actual ${history?.label || 'available history'} (${String(stock.start_date).slice(0, 10)} to ${String(stock.end_date).slice(0, 10)})`
    : sharpeLabel({
        sharpe, riskFreeRatePct: sharpeRiskFreeRatePct, yearsRequested,
        startDate: stock?.start_date, endDate: stock?.end_date,
      });
  const adv20Cr = (num(stock?.adv20_inr, 0) || 0) / 1e7;

  // 1. Long-term growth power
  const hasGrowthData = cagr != null && (returnWindowCovered ? !shortHistory : actualCagr != null);
  const partialGrowth = hasGrowthData && !returnWindowCovered;
  const firstAdjusted = num(stock?.first_tr_close);
  const lastAdjusted = num(stock?.last_tr_close);
  const actualTotalReturn = firstAdjusted > 0 && lastAdjusted > 0 && num(stock?.trading_days) >= 2
    && Date.parse(stock?.end_date) > Date.parse(stock?.start_date)
    ? (lastAdjusted / firstAdjusted - 1) * 100 : null;
  let growthScore = hasGrowthData ? clamp(Math.round(40 + cagr * 2.6), 10, 98) : null;
  const growthTone = !hasGrowthData ? 'mixed' : (cagr >= 13 ? 'good' : (cagr >= 7 ? 'mixed' : 'caution'));
  const growthStatus = !hasGrowthData
    ? (actualTotalReturn != null ? 'Actual return only — no growth score' : 'Growth history unavailable')
    : (cagr >= 16
      ? 'Strong long-term grower'
      : (cagr >= 11 ? 'Healthy steady grower' : (cagr >= 6 ? 'Modest growth' : 'Weak past growth')));
  const growthExampleYears = history?.exampleYears;
  const proj = hasGrowthData && growthExampleYears
    ? computeGrowthProjection(100000, cagr, growthExampleYears)
    : null;
  const growthExample = partialGrowth
    ? (actualTotalReturn == null ? '' : `A ₹1,00,000 investment at the start of this observed window would be around ${formatInrPlain(100000 * (1 + actualTotalReturn / 100))} using adjusted returns.`)
    : proj
    ? `At this pace, ₹1,00,000 put in ${growthExampleYears} ${growthExampleYears === 1 ? 'year' : 'years'} ago would be around ${formatInrPlain(proj.endInr)} today.`
    : (history?.label
      ? `This uses the ${history.label} of price history available for this stock.`
      : '');

  // 2. Price direction (Trend)
  const above50 = effectivePrice > 0 && sma50 > 0 && effectivePrice >= sma50;
  const above200 = effectivePrice > 0 && sma200 > 0 && effectivePrice >= sma200;
  const shortAboveLong = sma50 > 0 && sma200 > 0 && sma50 >= sma200;
  let trendScore = 50;
  let trendTone = 'mixed';
  let trendStatus = 'Moving sideways';
  let trendPlain = '';
  if (!hasTrendData) {
    trendScore = 50;
    trendTone = 'mixed';
    trendStatus = 'Not enough recent price history';
    trendPlain = 'Recent average price levels are not available yet for this stock, so treat price direction with extra care.';
  } else if (!hasOneYearAverage) {
    trendScore = above50 ? 66 : 40;
    trendTone = above50 ? 'good' : 'caution';
    trendStatus = above50 ? 'Above the recent average' : 'Below the recent average';
    trendPlain = above50
      ? `Today’s price (${formatPricePlain(effectivePrice)}) sits above its 2.5-month average (${formatPricePlain(sma50)}). There is not enough price history for a longer average.`
      : `Today’s price (${formatPricePlain(effectivePrice)}) sits below its 2.5-month average (${formatPricePlain(sma50)}). There is not enough price history for a longer average.`;
  } else if (above50 && above200 && shortAboveLong) {
    trendScore = 88;
    trendTone = 'good';
    trendStatus = 'Clear upward trend';
    trendPlain = `Today’s price (${formatPricePlain(effectivePrice)}) sits above both its 2.5-month average (${formatPricePlain(sma50)}) and 1-year average (${formatPricePlain(sma200)}). Buyers are clearly in control.`;
  } else if (above50 && above200) {
    trendScore = 74;
    trendTone = 'good';
    trendStatus = 'Price is above both averages';
    trendPlain = `Today’s price (${formatPricePlain(effectivePrice)}) sits above both its 2.5-month average (${formatPricePlain(sma50)}) and 1-year average (${formatPricePlain(sma200)}). The 2.5-month average is still below the 1-year average, so keep new buys gradual.`;
  } else if (above200) {
    trendScore = 66;
    trendTone = 'good';
    trendStatus = 'Long-term trend intact, short-term pause';
    trendPlain = `Price (${formatPricePlain(effectivePrice)}) is still above its 1-year average (${formatPricePlain(sma200)}), though it has cooled near its 2.5-month average (${formatPricePlain(sma50)}). Often a calmer spot to add gradually.`;
  } else if (above50 && !above200) {
    trendScore = 52;
    trendTone = 'mixed';
    trendStatus = 'Early recovery attempt';
    trendPlain = `Price has climbed back above its 2.5-month average (${formatPricePlain(sma50)}), but is still below its 1-year average (${formatPricePlain(sma200)}). Wait for stronger proof before committing big money.`;
  } else {
    trendScore = 24;
    trendTone = 'caution';
    trendStatus = 'Downward trend';
    trendPlain = `Price (${formatPricePlain(effectivePrice)}) is below both its 2.5-month average (${formatPricePlain(sma50)}) and 1-year average (${formatPricePlain(sma200)}). Avoid catching a falling stock in one lump sum.`;
  }

  // 3. Price calmness & safety
  const observedSafety = vol != null && vol >= 0 && maxDd != null && maxDd <= 0 && maxDd >= -100;
  const hasSafetyData = observedSafety && enoughRiskHistory;
  const absDd = hasSafetyData ? Math.abs(maxDd) : null;
  const safetyTaste = SAFETY_TASTE[tasteId(riskStyle)];
  const volPenalty = hasSafetyData ? Math.max(0, (vol - safetyTaste.volStart) * safetyTaste.volMult) : 0;
  const ddPenalty = hasSafetyData ? Math.max(0, (absDd - safetyTaste.ddStart) * safetyTaste.ddMult) : 0;
  const safetyScore = hasSafetyData ? clamp(Math.round(92 - volPenalty - ddPenalty), 15, 95) : null;
  const safetyTone = !hasSafetyData ? 'mixed' : (safetyScore >= 65 ? 'good' : (safetyScore >= 42 ? 'mixed' : 'caution'));
  const safetyStatus = !hasSafetyData
    ? observedSafety ? 'Short-window observation — longer history needed' : 'Swing history unavailable'
    : (safetyScore >= 65 ? 'Calm & steady' : (safetyScore >= 42 ? 'Normal ups & downs' : 'Bumpy / high swings'));
  const worstRemaining = hasSafetyData ? Math.max(5000, Math.round(100000 * (1 - absDd / 100))) : null;
  const recovered = stock?.drawdownRecovered;
  const safetyExample = !hasSafetyData
    ? ''
    : (recovered === false
      ? `In its worst historical slump, ₹1,00,000 temporarily dropped to about ${formatInrPlain(worstRemaining)} and has not fully recovered to the old peak.`
      : (recovered === true
        ? `In its worst historical slump, ₹1,00,000 temporarily dropped to about ${formatInrPlain(worstRemaining)} before recovering.`
        : `In its worst historical slump, ₹1,00,000 temporarily dropped to about ${formatInrPlain(worstRemaining)}.`));

  // 4. Reward vs safe bank FD
  const hasRewardData = sharpe != null && enoughRiskHistory;
  const fdScore = hasRewardData ? clamp(Math.round(45 + sharpe * 42), 12, 95) : null;
  const fdTone = !hasRewardData ? 'mixed' : (sharpe >= 0.55 ? 'good' : (sharpe >= 0.2 ? 'mixed' : 'caution'));
  const fdStatus = !hasRewardData
    ? 'Deposit comparison unavailable'
    : (sharpe >= 0.75
      ? 'Strong reward for the risk'
      : (sharpe >= 0.35 ? 'Decent reward vs safe deposit' : 'Weak reward vs safe 6.5% deposit'));
  const fdPlain = !hasRewardData
    ? 'The Sharpe ratio is not available for this stock yet.'
    : (sharpe >= 0.55
      ? `${sharpeText}. Historically, this stock has paid meaningfully more than a safe ${sharpeRiskFreeRatePct}% fixed deposit even after accounting for price bumps.`
      : (sharpe >= 0.2
        ? `${sharpeText}. Returns have modestly beaten a safe ${sharpeRiskFreeRatePct}% bank deposit, though you had to sit through noticeable ups and downs.`
        : `${sharpeText}. Historically, the extra return over a safe ${sharpeRiskFreeRatePct}% bank deposit has been thin compared to the price drops you had to endure.`));

  // 5. Buying heat & entry comfort right now
  const hasTimingData = rsi != null;
  let timingScore = hasTimingData ? 72 : null;
  let timingTone = hasTimingData ? 'good' : 'mixed';
  let timingStatus = hasTimingData ? 'Comfortable entry zone' : 'Buying heat unavailable';
  let timingPlain = hasTimingData ? '' : 'Today’s buying-heat reading is not available, so do not treat this as a calm or overheated entry.';
  if (!hasTimingData) {
    // Keep the unscored copy above.
  } else if (rsi >= 72) {
    timingScore = 36;
    timingTone = 'caution';
    timingStatus = 'Overheated right now';
    timingPlain = `Buying pressure is very hot (${formatHeatPlain(rsi)} out of 100). Chasing with a lump sum today carries a high chance of a short-term dip right after you buy.`;
  } else if (rsi >= 62) {
    timingScore = 62;
    timingTone = 'mixed';
    timingStatus = 'Warm — do not chase';
    timingPlain = `Recent buying has been brisk (${formatHeatPlain(rsi)} out of 100). Good trend, so split any purchase into smaller steps rather than buying all at once.`;
  } else if (rsi >= 40) {
    timingScore = 84;
    timingTone = 'good';
    timingStatus = 'Balanced — not overheated';
    timingPlain = `Buying pressure is right in the calm middle (${formatHeatPlain(rsi)} out of 100). Neither overheated nor panicking, which makes phased buying comfortable.`;
  } else if (rsi >= 30) {
    timingScore = 54;
    timingTone = 'mixed';
    timingStatus = 'Recently sold off';
    timingPlain = `Sellers have pushed the price down recently (${formatHeatPlain(rsi)} out of 100). Can offer better prices if the business is strong, but enter slowly.`;
  } else {
    timingScore = 34;
    timingTone = 'caution';
    timingStatus = 'Heavy selling pressure';
    timingPlain = `Price has fallen sharply (${formatHeatPlain(rsi)} out of 100). Wait for a few calm green days so you are not buying right into bad news.`;
  }

  const checks = [
    {
      id: 'growth',
      title: 'Long-Term Growth Power',
      score: growthScore,
      tone: growthTone,
      statusLabel: growthStatus,
      headlineValue: hasGrowthData ? `${cagr >= 0 ? '+' : ''}${cagr.toFixed(1)}% per year${partialGrowth ? ' · available history' : ''}`
        : actualTotalReturn != null ? `${actualTotalReturn >= 0 ? '+' : ''}${actualTotalReturn.toFixed(1)}% total return (observed window)` : 'Not available',
      plainMeaning: partialGrowth
        ? `Annualized from the actual ${history?.label || 'available'} of adjusted prices (${String(stock.start_date).slice(0, 10)} to ${String(stock.end_date).slice(0, 10)}). This is not a ${yearsRequested}-year return; the full requested window and its benchmark comparison are unavailable.`
        : hasGrowthData
        ? `Over the last ${yearsRequested} ${yearsRequested === 1 ? 'year' : 'years'} (${String(stock.start_date).slice(0, 10)} to ${String(stock.end_date).slice(0, 10)}), this stock grew at an average of ${cagr.toFixed(1)}% a year from its adjusted prices. ${comparisonSentence(comparison)}`
        : (actualTotalReturn != null
          ? 'Actual adjusted-price total return is shown; at least one year of sufficiently covered history is needed for an annualized growth score.'
          : !returnWindowCovered
          ? `Not available because this stock does not have ${yearsRequested} ${yearsRequested === 1 ? 'year' : 'years'} of adjusted price history.`
          : (shortHistory
            ? 'Not available because this stock has less than one full year of price history.'
            : 'The long-term growth rate could not be calculated from the price history available for this stock.')),
      exampleSentence: growthExample,
      hasData: hasGrowthData,
    },
    {
      id: 'trend',
      title: 'Price Direction Right Now',
      score: stock?.marketSession && !hasTrendData ? null : trendScore,
      hasData: !stock?.marketSession || hasTrendData,
      tone: trendTone,
      statusLabel: trendStatus,
      headlineValue: !hasTrendData
        ? 'Average price unavailable'
        : (!hasOneYearAverage
          ? (above50 ? 'Above 2.5-month average' : 'Below 2.5-month average')
          : (above200 ? 'Above 1-year average' : 'Below 1-year average')),
      plainMeaning: trendPlain,
      exampleSentence: recent.recent3mPct != null
        ? `Over the last 3 months, the price has moved ${recent.recent3mPct >= 0 ? '+' : ''}${recent.recent3mPct.toFixed(1)}%.`
        : '',
    },
    {
      id: 'safety',
      title: 'Price Calmness & Drop Risk',
      score: safetyScore,
      tone: safetyTone,
      statusLabel: safetyStatus,
      headlineValue: observedSafety
        ? `${Math.round(vol)}% annualized volatility · ${Math.round(maxDd)}% observed drawdown`
        : 'Swing history unavailable',
      plainMeaning: observedSafety
        ? `Annualized volatility is ${Math.round(vol)}%; the deepest peak-to-bottom fall in the observed ${history?.label || 'price window'} was ${Math.round(Math.abs(maxDd))}%. ${enoughRiskHistory ? 'These are historical observations, not future loss limits.' : 'At least 200 sessions spanning roughly one year are needed to score risk; this short window does not establish safety.'}`
        : 'Swing and worst-fall figures are not available for this stock yet.',
      exampleSentence: safetyExample,
      hasData: observedSafety,
      status: observedSafety ? 'ok' : 'missing',
    },
    {
      id: 'reward',
      title: 'Reward vs Safe Bank Deposit',
      score: fdScore,
      tone: fdTone,
      statusLabel: fdStatus,
      headlineValue: hasRewardData ? sharpeText : 'Not available',
      plainMeaning: fdPlain,
      hasData: hasRewardData,
      exampleSentence: adv20Cr > 0
        ? `About ₹${adv20Cr >= 10 ? Math.round(adv20Cr).toLocaleString('en-IN') : adv20Cr.toFixed(1)} crore of shares trade daily — ${adv20Cr >= 5 ? 'very easy to buy or sell anytime.' : 'smaller trading volume, so always set a fixed maximum price (limit order).'}`
        : '',
    },
    {
      id: 'timing',
      title: 'Buying Heat Today',
      score: timingScore,
      tone: timingTone,
      statusLabel: timingStatus,
      headlineValue: hasTimingData ? `${formatHeatPlain(rsi)} / 100 heat level` : 'Buying heat unavailable',
      plainMeaning: timingPlain,
      hasData: hasTimingData,
      exampleSentence: recent.high52w > 0 && currentPrice > 0 && !shortHistory
        ? `Currently ${Math.abs(Math.round(((currentPrice - recent.high52w) / recent.high52w) * 100))}% ${currentPrice >= recent.high52w * 0.99 ? 'near' : 'below'} its 1-year high of ${formatPricePlain(recent.high52w)}.`
        : '',
    },
  ];

  // Business & financial health checks (recent growth, profit, order book / demand, finance)
  const f = stock.fundamentals || null;
  const revYoY = num(f?.revenue_yoy_pct);
  const ttmRevCr = num(f?.ttm_revenue_cr);
  const roePct = num(f?.roe_pct);
  const opmPct = num(f?.opm_pct);
  const debtToEq = num(f?.debt_to_equity);
  const founderStakePct = num(f?.promoter_holding_pct);
  const divYieldPct = num(f?.dividend_yield_pct);
  const hasMergerJump = Boolean(f?.inorganic_ma_flag);

  // 6. Recent Business Growth
  if (revYoY != null) {
    const rawGrowthScore = clamp(Math.round(35 + revYoY * 2.1 - (hasMergerJump ? 12 : 0)), 10, 96);
    const rgTone = rawGrowthScore >= 68 ? 'good' : (rawGrowthScore >= 45 ? 'mixed' : 'caution');
    const rgStatus = revYoY >= 18
      ? 'Fast recent sales growth'
      : (revYoY >= 8 ? 'Steady recent sales growth' : (revYoY >= 0 ? 'Slow recent sales growth' : 'Sales are shrinking'));
    checks.push({
      id: 'recentGrowth',
      title: 'Recent Business Growth',
      score: rawGrowthScore,
      tone: rgTone,
      statusLabel: rgStatus,
      headlineValue: `${revYoY >= 0 ? '+' : ''}${revYoY.toFixed(1)}% yearly sales growth`,
      plainMeaning: hasMergerJump
        ? `Yearly sales grew ${revYoY.toFixed(1)}%, though part of this jump came from a one-time merger or acquisition. Watch the next 2 quarters to confirm normal growth.`
        : (revYoY >= 15
          ? 'The company is adding new business briskly, which usually supports share price growth over time.'
          : (revYoY >= 6
            ? 'Sales are moving forward at a steady pace without major hiccups.'
            : 'Recent sales momentum is sluggish — wait for business growth to pick up before sizing up.')),
      exampleSentence: ttmRevCr != null && ttmRevCr > 0
        ? `Total yearly sales stand at roughly ₹${Math.round(ttmRevCr).toLocaleString('en-IN')} crore.`
        : '',
      hasData: true,
    });
  } else {
    checks.push({
      id: 'recentGrowth',
      title: 'Recent Business Growth',
      score: null,
      tone: 'mixed',
      statusLabel: 'Live filings not available yet',
      headlineValue: 'Check latest quarterly sales',
      plainMeaning: 'Recent company sales numbers could not be loaded live for this stock yet. Check whether quarterly sales grew at least 10%–15% over last year before investing.',
      exampleSentence: '',
      hasData: false,
    });
  }

  // 7. Profit & Margins
  if (roePct != null || opmPct != null) {
    const profitBits = [];
    if (roePct != null) profitBits.push(`${roePct.toFixed(1)}% profit return`);
    if (opmPct != null) profitBits.push(`${opmPct.toFixed(1)}% margin`);
    const profScore = clamp(Math.round(
      20
      + (roePct != null ? roePct * 2.1 : 0)
      + (opmPct != null ? opmPct * 0.9 : 0)
      + (roePct == null || opmPct == null ? 12 : 0),
    ), 10, 96);
    const profTone = profScore >= 68 ? 'good' : (profScore >= 45 ? 'mixed' : 'caution');
    const profStatus = (roePct == null || roePct >= 18) && (opmPct == null || opmPct >= 15) && (roePct != null || opmPct != null)
      ? 'Strong profit engine'
      : ((roePct == null || roePct >= 12) ? 'Healthy profitability' : 'Thin profit margins');
    const profitMeaning = roePct != null && opmPct != null
      ? (roePct >= 15
        ? `The business earns ₹${Math.round(roePct)} in profit for every ₹100 of owners' money and keeps about ₹${Math.round(opmPct)} operating profit per ₹100 of sales.`
        : `The business earns ₹${Math.round(roePct)} per ₹100 of owners' money with ₹${Math.round(opmPct)} operating profit per ₹100 of sales — modest compared to top compounders.`)
      : (roePct != null
        ? `The business earns ₹${Math.round(roePct)} in profit for every ₹100 of owners' money.`
        : `The company keeps about ₹${Math.round(opmPct)} operating profit per ₹100 of sales.`);
    checks.push({
      id: 'profitability',
      title: 'Profit & Margins',
      score: profScore,
      tone: profTone,
      statusLabel: profStatus,
      headlineValue: profitBits.join(' · '),
      plainMeaning: profitMeaning,
      exampleSentence: opmPct != null && opmPct >= 20
        ? 'High margins give the company a cushion when raw-material or wage costs rise.'
        : (opmPct != null && opmPct < 10 ? 'Thin margins mean small cost increases can squeeze profits quickly.' : ''),
      hasData: true,
    });
  } else {
    checks.push({
      id: 'profitability',
      title: 'Profit & Margins',
      score: null,
      tone: 'mixed',
      statusLabel: 'Live filings not available yet',
      headlineValue: 'Check profit return & margin',
      plainMeaning: 'Profitability figures could not be loaded live for this stock yet. Look for steady net profit growth and healthy operating margins in the latest quarterly results.',
      exampleSentence: '',
      hasData: false,
    });
  }

  // 8. Order Book & Demand Visibility
  if (revYoY != null || opmPct != null) {
    const scaleBonus = ttmRevCr != null && ttmRevCr >= 1000 ? 8 : (ttmRevCr != null && ttmRevCr >= 300 ? 4 : 0);
    const obScore = clamp(Math.round(
      32
      + (revYoY != null ? revYoY * 1.6 : 0)
      + (opmPct != null ? opmPct * 0.7 : 0)
      + scaleBonus
      + (revYoY == null || opmPct == null ? 8 : 0),
    ), 12, 95);
    const obTone = obScore >= 68 ? 'good' : (obScore >= 45 ? 'mixed' : 'caution');
    const obStatus = obScore >= 68
      ? 'Strong demand & order pipeline'
      : (obScore >= 45 ? 'Steady order visibility' : 'Soft demand signals');
    const demandMeaning = revYoY != null && opmPct != null
      ? (obScore >= 68
        ? `Strong sales growth (+${revYoY.toFixed(1)}%) alongside solid operating margins (${opmPct.toFixed(1)}%) signals healthy order inflows and customer demand.`
        : `Moderate sales pace (${revYoY >= 0 ? '+' : ''}${revYoY.toFixed(1)}%) and ${opmPct.toFixed(1)}% operating margin point to steady rather than surging order inflows.`)
      : (revYoY != null
        ? `Latest yearly sales moved ${revYoY >= 0 ? '+' : ''}${revYoY.toFixed(1)}%. Confirm order inflows in the latest quarterly presentation.`
        : `Operating margin is ${opmPct.toFixed(1)}%. Confirm order inflows in the latest quarterly presentation.`);
    checks.push({
      id: 'orderBook',
      title: 'Order Book & Demand Visibility',
      score: obScore,
      tone: obTone,
      statusLabel: obStatus,
      headlineValue: obScore >= 68
        ? 'Growing orders with pricing power'
        : (obScore >= 45 ? 'Stable customer demand' : 'Demand needs watching'),
      plainMeaning: demandMeaning,
      exampleSentence: 'Tip: For exact order-book backlog (in ₹ crore) and new contract wins, confirm the latest quarterly investor presentation.',
      hasData: true,
    });
  } else {
    checks.push({
      id: 'orderBook',
      title: 'Order Book & Demand Visibility',
      score: null,
      tone: 'mixed',
      statusLabel: 'Check quarterly order updates',
      headlineValue: 'Verify order backlog in filings',
      plainMeaning: 'Exchange price feeds do not publish company order-book totals automatically. Check the latest quarterly presentation for order inflows and backlog-to-sales ratio.',
      exampleSentence: '',
      hasData: false,
    });
  }

  // 9. Financial Health & Debt
  if (debtToEq != null || founderStakePct != null) {
    const debtScore = debtToEq == null
      ? 60
      : (debtToEq <= 0.2 ? 90 : (debtToEq <= 0.6 ? 78 : (debtToEq <= 1.2 ? 58 : 30)));
    const stakeBonus = founderStakePct == null
      ? 0
      : (founderStakePct >= 50 ? 6 : (founderStakePct >= 30 ? 2 : -4));
    const finScore = clamp(Math.round(debtScore + stakeBonus), 12, 96);
    const finTone = finScore >= 68 ? 'good' : (finScore >= 45 ? 'mixed' : 'caution');
    const finStatus = debtToEq == null
      ? 'Debt figure not published'
      : (debtToEq <= 0
        ? 'No reported debt'
        : (debtToEq <= 0.3
          ? 'Very strong balance sheet'
          : (debtToEq <= 0.8 ? 'Comfortable debt level' : 'Heavy debt — watch interest costs')));
    const debtHeadline = [
      debtToEq != null ? `${debtToEq.toFixed(2)}x debt vs own money` : null,
      founderStakePct != null ? `${Math.round(founderStakePct)}% founders' stake` : null,
    ].filter(Boolean).join(' · ');
    const debtMeaning = debtToEq == null
      ? `Founders own about ${Math.round(founderStakePct)}% of the company. Debt-to-equity was not published, so this score uses the founders' stake only.`
      : (debtToEq <= 0
        ? 'The company reports no debt compared with its own money, which keeps interest costs from squeezing profits.'
        : (debtToEq <= 0.3
          ? 'The company carries very little debt compared to its own money, making it resilient during market downturns or high interest rates.'
          : (debtToEq <= 0.8
            ? 'Debt is at a manageable level relative to the company’s own money.'
            : 'Debt is on the higher side. If profits dip or interest rates stay high, debt repayments can pressure the stock.')));
    checks.push({
      id: 'financialHealth',
      title: 'Financial Health & Debt',
      score: finScore,
      tone: finTone,
      statusLabel: finStatus,
      headlineValue: debtHeadline,
      plainMeaning: debtMeaning,
      exampleSentence: divYieldPct != null && divYieldPct > 0.2
        ? `Also pays roughly ${divYieldPct.toFixed(1)}% yearly cash dividend.`
        : '',
      hasData: true,
    });
  } else {
    checks.push({
      id: 'financialHealth',
      title: 'Financial Health & Debt',
      score: null,
      tone: 'mixed',
      statusLabel: 'Live filings not available yet',
      headlineValue: 'Check debt & cash position',
      plainMeaning: 'Balance-sheet numbers could not be loaded live for this stock yet. Prefer companies with low debt compared to their own money and steady cash flow.',
      exampleSentence: '',
      hasData: false,
    });
  }

  checks.push(...buildBuyStrategyChecks({ stock, currentPrice, recent }));

  return {
    checks,
    raw: { cagr: hasGrowthData ? cagr : null, vol, maxDd, absDd, rsi, sma50, sma200: hasOneYearAverage ? sma200 : null, sharpe, adv20Cr, above50, above200: hasOneYearAverage && above200, shortAboveLong },
  };
}

function standingCheck(stock, peers, asOfToday, reportedStock = stock) {
  const ranked = rankStanding({ stock, peers, asOfToday, reportedStock });
  const labeled = scoreLabel(ranked.score);
  const eligible = ranked.peerCount >= 3 && ranked.score != null;
  return {
    id: 'peerRank',
    title: 'Standing vs Same Business Type',
    score: eligible ? ranked.score : null,
    rankEligible: eligible,
    hasData: eligible,
    status: eligible ? 'ok' : 'missing',
    tone: eligible ? labeled.tone : 'mixed',
    statusLabel: ranked.statusLabel,
    headlineValue: eligible ? `${ranked.score}/100 comparable business quality` : 'No rank',
    plainMeaning: eligible
      ? 'Position among the comparable scored companies is separate from business quality. A lower rank does not necessarily warrant selling.'
      : 'A same-type rank needs at least 3 peers that share the same scored metrics. Available comparison companies are shown even when a score is unavailable.',
    exampleSentence: '',
    peerCount: ranked.peerCount,
    rankPosition: ranked.rankPosition,
    rankTied: ranked.rankTied,
    comparisonRows: ranked.comparisonRows,
    peerUniverse: buildPeerUniverse(reportedStock,peers,asOfToday),
    comparisonSector: ranked.sector,
    peerClassification: ranked.peerClassification, directCount: ranked.directCount, relatedCount: ranked.relatedCount,
    switchDecision: peerSwitchDecision(ranked),
  };
}

function scoreHealthAndOverall({
  stock,
  currentPrice,
  history,
  recent,
  scoreRow,
  riskStyle = 'balanced',
  peers = [],
  asOfToday = null,
  reportedStock = stock,
}) {
  const built = buildHealthChecks({
    stock,
    currentPrice,
    history,
    recent,
    scoreRow,
    riskStyle,
  });
  const businessType = businessTypeFromStock(reportedStock);
  const checks = applyBusinessScorecard(built.checks, {
    businessType,
    fundamentals: stock?.fundamentals || null,
    asOfToday: reportedStock?.marketSession?.asOf || asOfToday,
    stock,
    peers,
    reportedFundamentals: reportedStock?.marketSession ? reportedStock.fundamentals : null,
  });
  checks.push(standingCheck(stock, peers, asOfToday, reportedStock));
  const raw = built.raw;
  const coverage = coverageOf(checks);
  const scoredChecksCount = checks.filter(checkIsUsed).length;
  const uncapped = weightedScore(checks, businessType);
  const decisionScore = uncapped == null ? null : applyRatingCaps(uncapped, checks);
  // A price-only scorecard is not a complete company rating when the listing
  // cannot be classified. Keep the evidence available as market research instead.
  const classifiedForOverall = !reportedStock?.marketSession || businessType !== 'unknown';
  const overallScore = classifiedForOverall && coverage.coverageRatio >= MIN_SCORE_COVERAGE ? decisionScore : null;
  let displayChecks = checks;
  let displayCoverage = coverage;
  let provisionalScore = null;
  let providerScoredCount = 0;
  // Current display only: not passed into the position-sizing or peer-rank engine.
  if (overallScore == null && reportedStock?.marketSession?.asOf) {
    const observations = applyBusinessScorecard(built.checks, {
      businessType, fundamentals: stock?.fundamentals || null,
      asOfToday: reportedStock.marketSession.asOf, stock, peers,
      reportedFundamentals: reportedStock.fundamentals, allowProviderScore: true,
    });
    const byId = new Map(observations.map(check => [check.id, check]));
    displayChecks = checks.map(check => checkIsUsed(check) ? check : byId.get(check.id) || check);
    providerScoredCount = displayChecks.filter(check => check.provisional && checkIsUsed(check)).length;
    displayCoverage = coverageOf(displayChecks);
    if (classifiedForOverall && providerScoredCount > 0 && displayCoverage.coverageRatio >= MIN_SCORE_COVERAGE) {
      const observedScore = weightedScore(displayChecks, businessType);
      provisionalScore = observedScore == null ? null : applyRatingCaps(observedScore, displayChecks);
    }
  }
  return {
    checks, displayChecks, displayCoverage, provisionalScore, providerScoredCount,
    raw,
    overallScore,
    decisionScore,
    scoredChecksCount,
    coverage,
    businessType,
    scoreWeights: weightsForBusinessType(businessType),
  };
}

// A research-only baseline is deliberately separate from the sector-specific overall
// rating and the position decision. Never renormalize missing company checks into a
// full investment recommendation, and never score an invented neutral price trend.
const MARKET_RESEARCH_WEIGHTS = { growth: 14, trend: 14, safety: 10, reward: 8, timing: 8 };
const OPERATING_TYPES = new Set(['order_driven', 'general', 'it_software', 'market_services', 'asset_heavy_services']);
const CORE_OPERATING_METRICS = [
  ['revenue_yoy_pct', 'revenueGrowth', 'Revenue growth'],
  ['opm_pct', 'operatingMargin', 'Operating margin'],
  ['roe_pct', 'roe', 'Return on equity'],
];

export function buildCoreResearchRating({ stock, checks, businessType, price }) {
  if (!stock?.marketSession?.asOf || stock.isSampleData || stock.provenance?.origin !== 'VERIFIED_MARKET'
      || String(stock.source || '').toUpperCase() === 'DUCKDB_LAKE'
      || ['SUSPENDED', 'DELISTED'].includes(stock.status)
      || !(num(stock.trading_days, 0) >= 20)) return null;

  const marketChecks = checks.filter(check => MARKET_RESEARCH_WEIGHTS[check.id] != null
    && checkIsUsed(check)
    && (check.id !== 'trend' || (price > 0 && check.statusLabel !== 'Not enough recent price history'
      && (num(stock.sma50) > 0 || num(stock.sma200) > 0 || num(stock.sma252) > 0))));
  if (marketChecks.length < 3) return null;
  const market = weightedFactors(marketChecks, id => MARKET_RESEARCH_WEIGHTS[id]);
  const marketScore = Math.round(market.rawScore);
  // Use only verified, recent publication-dated common financial metrics for operating companies.
  // These supplement (never stand in for) bespoke sector metrics such as book-to-bill or ROCE.
  const common = OPERATING_TYPES.has(businessType) ? CORE_OPERATING_METRICS.flatMap(([key, id, title]) => {
    const metric = companyMetric(key, stock.fundamentals, stock.marketSession.asOf, true);
    const currentDay = String(stock.marketSession.asOf).slice(0, 10);
    const age = (Date.parse(currentDay) - Date.parse(metric.period)) / 86400000;
    if (metric.status !== 'ok' || !metric.source || !metric.period || !metric.asOf
        || metric.period > metric.asOf || !Number.isFinite(age) || age < 0 || age > 200) return [];
    const score = scoreCompanyMetric(id, metric.value);
    return score == null ? [] : [{ id, title, value: metric.value, score, period: metric.period, source: metric.source }];
  }) : [];
  const companyScore = common.length >= 2
    ? Math.round(common.reduce((sum, metric) => sum + metric.score, 0) / common.length) : null;
  const score = companyScore == null ? marketScore : Math.round(0.7 * marketScore + 0.3 * companyScore);
  return {
    score, tone: 'mixed', label: companyScore == null ? 'Market research' : 'Core research',
    marketScore, companyScore, marketChecks: marketChecks.length, companyChecks: common,
    marketCheckTitles: marketChecks.map(check => check.title),
    breakdown: {
      kind: companyScore == null ? 'market' : 'core', score,
      stages: [
        { label: 'Market checks', share: companyScore == null ? 100 : 70, score: marketScore, ...market },
        ...(companyScore == null ? [] : [{
          label: 'Common financial checks', share: 30, score: companyScore,
          ...weightedFactors(common.map(metric => ({ ...metric, headlineValue: `${metric.value}%` })), () => 1),
        }]),
      ],
      missing: checks.filter(check => MARKET_RESEARCH_WEIGHTS[check.id] != null
        && !marketChecks.includes(check)).map(check => check.title),
    },
    summary: companyScore == null
      ? `${marketChecks.length} of 5 market checks scored from available verified price history and the current quote where relevant.`
      : `Market rating ${marketScore}/100 (70%) and common financial rating ${companyScore}/100 (30%); ${marketChecks.length}/5 market and ${common.length}/3 financial checks.`,
    basisNote: 'Research only. Sector-specific company quality, valuation and peer checks are still required for the full rating.',
  };
}

// A sparse but genuine observation can be useful before the full scorecard
// is ready. Keep this separate from overall/company quality and trade sizing.
export function buildLimitedEvidenceRating({ stock, checks = [], businessType, price }) {
  if (!stock?.marketSession?.asOf || !stock.found || stock.isSampleData
      || String(stock.source || '').toUpperCase() === 'DUCKDB_LAKE'
      || ['SUSPENDED', 'DELISTED'].includes(stock.status)
      || stock.research?.issuerResolved === false || stock.research?.listingResolved === false) return null;
  const verifiedMarket = stock.provenance?.origin === 'VERIFIED_MARKET';
  const identifiedListing = Boolean(stock.listingId && stock.isin && stock.exchange);
  if (!verifiedMarket && !identifiedListing) return null;

  const health = limitedHealth(stock, businessType);
  const metric = health?.checks.find(c => health.evidenceIds.includes(c.id));
  // Prefer the independently sourced, dated company metric. Its score is only
  // about that metric, not a proxy for solvency or the overall business.
  if (metric) {
    const score = metric.score;
    const factor = { ...metric, provisional: true };
    return {
      score, label: metric.title + ' research', tone: 'mixed', provisional: true,
      companyScore: null, marketChecks: 0, companyChecks: [],
      limited: true,
      summary: metric.title + ' ' + metric.headlineValue + ' · ' + metric.source + ' · ' + metric.period,
      basisNote: 'One financial metric only. This is not an overall company rating; missing sector-specific checks and trade sizing remain separate.',
      breakdown: { kind: 'limited_metric', businessType, score, stages: [
        { label: metric.title, share: 100, score, ...weightedFactors([factor], () => 1) },
      ] },
    };
  }
  const growth = buildFinancialGrowth({ stock, asOf: stock.marketSession.asOf });
  const growthRows=(growth?.rows || []).filter(r=>r.primary && Number.isFinite(r.primary.score));
  if (growthRows.length) {
    const aggregate=Number.isFinite(growth.score);
    const selected=aggregate?growthRows:[...growthRows].sort((a,b)=>b.weight-a.weight).slice(0,1);
    const factors = selected.map(r => ({
      id:'limited_growth_'+r.id, title:r.label, score:r.primary.score*10,
      headlineValue:r.primary.value.toFixed(2)+'%', period:r.primary.period,
      plainMeaning:r.primary.source+' · '+r.primary.basis, provisional:!r.primary.verified, weight:r.weight,
    }));
    const stage=weightedFactors(factors,id=>factors.find(f=>f.id===id)?.weight);
    const score=aggregate?Math.round(growth.score*10):Math.round(stage.rawScore);
    return {
      score, label:aggregate?'Business growth research':selected[0].label+' growth research', tone:'mixed', provisional:true, limited:true,
      marketChecks:0, companyScore:null, companyChecks:[],
      summary:aggregate?growth.count+' growth measures · '+growth.coverage+'% growth coverage':factors[0].title+' '+factors[0].headlineValue+' · '+factors[0].plainMeaning+' · '+factors[0].period,
      basisNote:'Financial growth only. No overall company quality or trade permission inferred.',
      breakdown:{kind:'limited_growth',businessType,score,stages:[{label:'Business growth',share:100,score,...stage}]},
    };
  }
  if (!verifiedMarket || num(stock.trading_days, 0) < 20
      || (stock.coverage && (stock.coverage.basis !== 'TOTAL_RETURN' || stock.coverage.missingArchives > 0))) return null;
  const usable = checks.filter(c => MARKET_RESEARCH_WEIGHTS[c.id] != null && checkIsUsed(c)
    && Number.isFinite(c.score) && (c.id !== 'trend' || (price > 0
      && (num(stock.sma50) > 0 || num(stock.sma200) > 0 || num(stock.sma252) > 0))));
  if (!usable.length) return null;
  const stage = weightedFactors(usable, id => MARKET_RESEARCH_WEIGHTS[id]);
  const score = Math.round(stage.rawScore);
  return {
    score, label: usable.length === 1 ? usable[0].title + ' research' : 'Limited market research',
    tone: 'mixed', provisional: true, limited: true, marketChecks: usable.length, companyScore: null, companyChecks: [],
    summary: usable.map(c => c.title + ': ' + c.headlineValue).join(' · '),
    basisNote: 'Only available verified market checks. Not a full safety, company or investment rating.',
    breakdown: { kind: 'limited_market', businessType, score, stages: [{ label: 'Available market checks', share: 100, score, ...stage }] },
  };
}

function historyClosePrice(stock) {
  const fallbackSeriesPrice = Array.isArray(stock?.recentSeries) && stock.recentSeries.length
    ? num(stock.recentSeries[0]?.raw_close ?? stock.recentSeries[0]?.split_adj_close ?? stock.recentSeries[0]?.close, 0)
    : 0;
  return num(stock?.last_raw_close) || fallbackSeriesPrice || 0;
}

/**
 * Stock Plan Overall rating for a 10-year analytics payload.
 * Uses the history close as today's price. Unadjusted lake history is ineligible
 * unless a later caller supplies a broker price through buildDeepAnalysisPlan.
 */
export function overallRatingFromStock(stock, scoreRow = null, riskStyle = 'balanced', peers = []) {
  if (!stock || !stock.found) return { eligible: false, score: null };
  if (String(stock.source || '').toUpperCase() === 'DUCKDB_LAKE') {
    return { eligible: false, score: null };
  }
  const reportedStock = stock;
  if (stock.marketSession?.asOf) {
    const input = buildStockInput({ symbol: stock.symbol, businessType: businessTypeFromStock(stock), stock, asOf: stock.marketSession.asOf });
    if (stock.fundamentals) {
      const dated = Object.fromEntries(Object.entries(stock.fundamentals).filter(([key]) => {
        const metric = input.metrics[key];
        return !metric || (metric.evidenceStatus ?? metric.status) === 'ok';
      }));
      stock = { ...stock, fundamentals: dated };
    }
  }
  const yearsRequested = Math.max(1, Math.round(num(stock.yearsRequested, 10)));
  const history = resolveHistoryWindow(stock, yearsRequested);
  const currentPrice = historyClosePrice(stock);
  const recent = deriveRecentStats(stock.recentSeries, currentPrice);
  const { overallScore } = scoreHealthAndOverall({
    stock,
    currentPrice,
    history,
    recent,
    scoreRow,
    riskStyle,
    peers,
    asOfToday: reportedStock.marketSession?.asOf || stock?.end_date || null,
    reportedStock,
  });
  return { eligible: true, score: overallScore };
}

function analystSellLine(brief, symbol) {
  if (!briefMatchesSymbol(brief, symbol)) return null;
  return num(brief?.target);
}

function briefMatchesSymbol(brief, symbol) {
  if (!brief) return false;
  const briefSymbol = String(brief.symbol || '').trim().toUpperCase();
  const planSymbol = String(symbol || '').trim().toUpperCase();
  return !(briefSymbol && planSymbol && briefSymbol !== planSymbol);
}

function applyTask6PriceZones(priceZones, {
  brief,
  symbol,
  asOf,
  historyYears,
  overCap = false,
} = {}) {
  if (!priceZones) return priceZones;
  const matched = briefMatchesSymbol(brief, symbol) ? brief : null;
  const zones = analystPriceZones({
    brief: matched,
    price: priceZones.currentPrice,
    asOf,
    overCap,
  });
  const review = reviewLevelFromHistory({
    low: priceZones.low52w,
    historyYears,
  });
  const bandsOn = zones.bands != null;
  return {
    ...priceZones,
    buyRangeLow: bandsOn ? zones.add?.low ?? null : null,
    buyRangeHigh: bandsOn ? zones.add?.high ?? null : null,
    strongBuyLow: null,
    strongBuyHigh: null,
    normalBuyLow: bandsOn ? zones.hold?.low ?? null : null,
    normalBuyHigh: bandsOn ? zones.hold?.high ?? null : null,
    holdRangeLow: bandsOn ? zones.hold?.low ?? null : null,
    holdRangeHigh: bandsOn ? zones.hold?.high ?? null : null,
    trimReviewPrice: bandsOn ? zones.review?.low ?? null : null,
    stretchSellPrice: bandsOn ? zones.figures?.high?.value ?? zones.review?.high ?? null : null,
    safetyFloorPrice: review.price,
    reviewLevelPrice: review.price,
    reviewLevelLabel: review.label,
    zoneState: zones.state,
    zoneLabel: zones.label,
    historyOnly: !bandsOn,
    hideAdd: zones.hideAdd,
  };
}

function suppressAddsAboveHighTarget(plan) {
  if (!plan?.priceZones || plan.priceZones.zoneState !== 'ABOVE_ALL') return plan;
  const kept = (plan.nextSteps || []).filter((step) => {
    const label = `${step?.actionLabel || ''} ${step?.reason || ''}`;
    if (/do not add/i.test(step?.actionLabel || '')) return true;
    return !/\b(buy|add)\b/i.test(label);
  }).map((step, index) => ({ ...step, stepNumber: index + 1 }));
  const note = String(plan.amountRange?.note || '');
  return {
    ...plan,
    nextSteps: kept.length ? kept : [{
      stepNumber: 1,
      actionLabel: 'Do not add',
      timing: 'Right now',
      triggerPrice: plan.priceZones.currentPrice ?? null,
      triggerText: 'Above all analyst targets. Do not add.',
      amountMinInr: 0,
      amountMaxInr: 0,
      minShares: 0,
      maxShares: 0,
      reason: 'Today’s price is above every published analyst target, so no add is offered.',
      cancelIf: 'Recheck if dated analyst targets change.',
    }],
    amountRange: plan.amountRange
      ? {
        ...plan.amountRange,
        note: /\badd\b/i.test(note)
          ? 'Keep holding. Today’s price is above every published analyst target.'
          : plan.amountRange.note,
      }
      : plan.amountRange,
  };
}

function suppressPurchaseStepsWithoutRanges(plan) {
  if (!plan?.priceZones?.historyOnly) return plan;
  const nextSteps = (plan.nextSteps || []).filter(step =>
    !/\b(buy|add|accumulate|tracker|purchase)\b/i.test(step.actionLabel || ''));
  if (!plan.nextSteps?.length || nextSteps.length === plan.nextSteps.length) return plan;
  return {
    ...plan,
    nextSteps: nextSteps.length ? nextSteps.map((step, i) => ({ ...step, stepNumber: i + 1 })) : [{
      stepNumber: 1,
      timing: 'Next review',
      actionLabel: 'Check for an updated analyst reference',
      triggerText: 'Wait for valid and sufficiently recent analyst data.',
      reason: 'There is no eligible analyst price range.',
      cancelIf: 'Recheck when the source publishes updated targets.',
    }],
  };
}

function buyLadderPrices(priceZones, currentPrice, isOverheated) {
  const buyHigh = priceZones.buyRangeHigh;
  const publishedLow = priceZones.buyRangeLow;
  if (!(buyHigh > 0)) {
    return { buy1Price: null, buy2Price: null, buy3Price: null, buyLow: null, buyHigh: null, inRange: false };
  }
  const buyLow = publishedLow > 0 ? publishedLow : buyHigh;
  const mid = floorPriceTick((buyLow + buyHigh) / 2) || buyLow;
  const inRange = currentPrice > 0 && currentPrice <= buyHigh
    && (!(buyLow > 0) || currentPrice >= buyLow);
  const buy1Price = (!isOverheated && inRange) ? currentPrice : (currentPrice < buyLow ? buyLow : buyHigh);
  const buy2Price = mid < buy1Price ? mid : buyLow;
  const buy3Price = buyLow < buy2Price ? buyLow : buy2Price;
  return { buy1Price, buy2Price, buy3Price, buyLow, buyHigh, inRange };
}

function buyStepTrigger(price, { near = false } = {}) {
  if (!(price > 0)) {
    return {
      triggerPrice: 0,
      triggerText: 'Only inside the add range',
    };
  }
  return {
    triggerPrice: price,
    triggerText: near
      ? `Near ${formatPricePlain(price)} (set a fixed max price)`
      : formatPriceRange(null, price),
  };
}

function buyRangeTriggerText(priceZones) {
  const rangeLabel = formatPriceRange(priceZones?.buyRangeLow, priceZones?.buyRangeHigh);
  if (!rangeLabel) {
    return 'Only inside the add range';
  }
  return priceZones.buyRangeLow > 0 && priceZones.buyRangeLow < priceZones.buyRangeHigh
    ? `Near ${rangeLabel}`
    : rangeLabel;
}

function buildPriceZones(currentPrice, sma50, sma200, recent) {
  const price = currentPrice > 0 ? currentPrice : 100;
  const stepPct = clamp((recent.avgDailyMovePct || 1.8) * 2.2, 3.0, 7.5) / 100;

  const anchorLow = Math.min(
    price * (1 - stepPct),
    sma50 > 0 && sma50 < price && sma50 > price * 0.85 ? sma50 : price * (1 - stepPct),
  );
  const normalBuyHigh = roundPrice(price);
  const normalBuyLow = roundPrice(Math.min(anchorLow, price * (1 - Math.max(0.03, stepPct))));

  const deepAnchor = sma200 > 0 && sma200 < normalBuyLow && sma200 > price * 0.75
    ? sma200
    : normalBuyLow * (1 - Math.max(0.04, stepPct));
  const strongBuyHigh = roundPrice(Math.min(normalBuyLow * 0.99, price * (1 - stepPct * 1.4)));
  const strongBuyLow = roundPrice(Math.min(deepAnchor, strongBuyHigh * 0.94));

  const trimBase = Math.max(
    price * (1 + Math.max(0.08, stepPct * 2.0)),
    recent.high52w > price * 1.05 ? recent.high52w : price * 1.12,
  );
  const trimReviewPrice = roundPrice(trimBase);
  const stretchSellPrice = roundPrice(trimReviewPrice * (1 + Math.max(0.08, stepPct * 1.5)));

  const safetyFloorCandidate = sma200 > 0 && sma200 < price
    ? Math.min(sma200 * 0.96, price * 0.88)
    : price * (1 - Math.max(0.10, stepPct * 2.4));
  let safetyFloorPrice = roundPrice(Math.max(price * 0.72, Math.min(safetyFloorCandidate, strongBuyLow * 0.95)));

  // Enforce clean monotonic price bands so zones never invert after rounding
  const minTick = price >= 5000 ? 10 : (price >= 500 ? 5 : (price >= 50 ? 1 : 0.5));
  const curRounded = roundPrice(price);
  let nbHigh = curRounded;
  let nbLow = Math.min(normalBuyLow, nbHigh - minTick);
  let sbHigh = Math.min(strongBuyHigh, nbLow - minTick);
  let sbLow = Math.min(strongBuyLow, sbHigh - minTick);
  safetyFloorPrice = Math.min(safetyFloorPrice, sbLow - minTick);
  let trimReview = Math.max(trimReviewPrice, nbHigh + minTick);
  let stretchSell = Math.max(stretchSellPrice, trimReview + minTick);

  return {
    currentPrice: price,
    strongBuyLow: Math.max(minTick, sbLow),
    strongBuyHigh: Math.max(minTick * 2, sbHigh),
    normalBuyLow: Math.max(minTick * 3, nbLow),
    normalBuyHigh: nbHigh,
    trimReviewPrice: trimReview,
    stretchSellPrice: stretchSell,
    safetyFloorPrice: Math.max(minTick * 0.5, safetyFloorPrice),
    high52w: recent.high52w > 0 ? recent.high52w : null,
    low52w: recent.low52w > 0 ? recent.low52w : null,
    avg50: sma50 > 0 ? sma50 : null,
    avg200: sma200 > 0 ? sma200 : null,
    recent1mPct: recent.recent1mPct,
    recent3mPct: recent.recent3mPct,
    recent1yPct: recent.recent1yPct,
  };
}

function splitIntoTranches(minTotal, maxTotal, weights) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => ({
    minInr: roundRupees((minTotal * w) / sum),
    maxInr: roundRupees((maxTotal * w) / sum),
  }));
}

function sharesRange(minInr, maxInr, price) {
  if (!(price > 0)) return { minShares: 0, maxShares: 0 };
  const minShares = Math.max(0, Math.floor(minInr / price));
  const maxShares = Math.max(minShares, Math.round(maxInr / price));
  return { minShares, maxShares };
}

function roundedTrimAmount(rawInr, capInr) {
  const raw = Math.max(0, rawInr);
  const cap = Math.max(0, capInr);
  if (raw <= 0 || cap <= 0) return 0;
  const rounded = tradeRupees(raw) || Math.round(raw);
  if (!(rounded > 1)) return 0;
  return Math.min(cap, rounded);
}

function trimBandAmounts(ownedValue, targetValueMinInr, targetValueMaxInr) {
  const rawLow = Math.max(1, ownedValue - targetValueMaxInr);
  const rawHigh = Math.max(rawLow, ownedValue - Math.max(0, targetValueMinInr));
  const trimLow = roundedTrimAmount(rawLow, rawHigh);
  const trimHigh = Math.max(trimLow, roundedTrimAmount(rawHigh, rawHigh));
  return { trimLow, trimHigh };
}

function sellTriggerPrice(currentPrice, trimReviewPrice) {
  if (!(trimReviewPrice > 0)) return currentPrice;
  if (!(currentPrice > 0)) return trimReviewPrice;
  return currentPrice >= trimReviewPrice ? currentPrice : trimReviewPrice;
}

function buildStaggeredStrategy({
  symbol,
  owned,
  ownedShares,
  ownedValue,
  avgBuyPrice,
  currentPrice,
  priceZones,
  verdictCode,
  isOverheated,
  effectiveCashInr,
  targetValueMaxInr,
  targetMaxPct,
  marketMood,
  taxInfo,
  sellSteps = [],
  sellCapShares = 0,
  above200 = true,
  hasOneYearAverage = true,
}) {
  const minTick = currentPrice >= 500 ? 5 : 1;
  const isCaution = verdictCode === 'caution';

  // --- 1. Staggered Profit-Booking Ladder (never 100% exit) ---
  // Owned ladders only restage the main plan's sell steps: same first price, no more shares.
  const coreFloorPct = isCaution ? 25 : 50;
  const sellSplits = isCaution ? [40, 35] : [15, 20, 15];
  const basePrice = Math.max(currentPrice || 0, avgBuyPrice || 0) || currentPrice || 1;
  const trimTarget = priceZones.trimReviewPrice || roundPrice(basePrice * 1.15);
  const stretchTarget = priceZones.stretchSellPrice || roundPrice(trimTarget * 1.1);
  const planSteps = (sellSteps || []).filter((step) => step?.triggerPrice > 0);

  let book1Price;
  let book2Price;
  let book3Price;

  if (isCaution) {
    // A caution reduce ladder stays on the main plan's two sell prices; the profit-booking zone is not a sell trigger.
    book1Price = planSteps[0]?.triggerPrice ?? (roundPrice(basePrice) || basePrice);
    book2Price = Math.max(planSteps[1]?.triggerPrice ?? book1Price + minTick, book1Price);
  } else {
    book1Price = planSteps[0]?.triggerPrice ?? trimTarget;
    book3Price = Math.max(stretchTarget, book1Price + 2 * minTick);
    const namedSecond = planSteps[1]?.triggerPrice;
    book2Price = namedSecond > book1Price
      ? namedSecond
      : clamp(
        roundPrice((book1Price + book3Price) / 2) || book1Price + minTick,
        book1Price + minTick,
        book3Price - minTick,
      );
    if (book2Price > book3Price) book3Price = book2Price;
  }
  const sellsBelowCost = (price) => owned && avgBuyPrice > 0 && price < avgBuyPrice;
  // A trim that starts below the average buy price books a loss, so it reads as a reduce plan.
  const reduceCopy = isCaution || sellsBelowCost(book1Price);

  const totalShares = owned ? Math.max(0, Math.round(ownedShares || 0)) : 0;
  const coreFloorShares = totalShares >= 2
    ? Math.max(1, Math.round(totalShares * (coreFloorPct / 100)))
    : totalShares;
  const bookCapShares = owned
    ? Math.max(0, Math.min(totalShares - coreFloorShares, Math.round(sellCapShares || 0)))
    : 0;
  const allowedSharesAt = (price) => {
    const reached = planSteps.filter((step) => step.triggerPrice <= price);
    const stepShares = reached.reduce((sum, step) => sum + Math.max(0, Math.round(step.maxShares || 0)), 0);
    return Math.min(bookCapShares, stepShares);
  };

  const belowCostPurpose = `Shrinks the oversized stake toward the safe size. This price is below your average buy price (${formatPricePlain(avgBuyPrice)}), so this slice sells at a loss.`;
  const book2BelowCost = !isCaution && sellsBelowCost(book2Price);
  const book3BelowCost = !isCaution && sellsBelowCost(book3Price);
  const profitSpecs = [
    {
      id: 'book-1',
      labelPrefix: reduceCopy ? 'Reduce' : 'Book',
      labelSuffix: reduceCopy ? 'First slice' : 'Early lock-in',
      pct: sellSplits[0],
      triggerPrice: book1Price,
      purpose: isCaution
        ? 'Trims initial risk on strength without panic-selling the whole position.'
        : (reduceCopy ? belowCostPurpose : 'Locks in first gains early so a sudden reversal does not erase your profit.'),
      pauseIf: `Pause if ${symbol} drops below ${formatPricePlain(priceZones.safetyFloorPrice)} — review fundamentals first.`,
    },
    {
      id: 'book-2',
      labelPrefix: isCaution || book2BelowCost ? 'Reduce' : 'Book',
      labelSuffix: isCaution ? 'On bounce' : (book2BelowCost ? 'Next slice' : 'Main target'),
      pct: sellSplits[1],
      triggerPrice: book2Price,
      purpose: isCaution
        ? 'Uses a rebound toward fair value to free up more capital calmly.'
        : (book2BelowCost ? belowCostPurpose : 'Books the core planned profit around the main target zone.'),
      pauseIf: 'Skip if quarterly earnings accelerate sharply and justify holding more.',
    },
    ...(isCaution ? [] : [{
      id: 'book-3',
      labelPrefix: book3BelowCost ? 'Reduce' : 'Book',
      labelSuffix: book3BelowCost ? 'Last slice' : 'Stretch rally',
      pct: sellSplits[2],
      triggerPrice: book3Price,
      purpose: book3BelowCost
        ? belowCostPurpose
        : 'Captures euphoria on a strong rally without trying to time the exact top.',
      pauseIf: `Cancel if price cools back to ${formatPricePlain(priceZones.normalBuyLow)} before reaching this level.`,
    }]),
  ];

  const splitTotal = sellSplits.reduce((a, b) => a + b, 0);
  let splitSoFar = 0;
  let bookedShares = 0;
  const sizedTranches = profitSpecs.map((spec, idx) => {
    splitSoFar += spec.pct;
    let shares = 0;
    if (bookCapShares > 0) {
      const cumulativeTarget = idx === profitSpecs.length - 1
        ? bookCapShares
        : Math.round((bookCapShares * splitSoFar) / splitTotal);
      const cumulative = Math.min(cumulativeTarget, allowedSharesAt(spec.triggerPrice));
      shares = Math.max(0, cumulative - bookedShares);
      bookedShares += shares;
    }
    return { ...spec, shares };
  });
  const profitTranches = (owned ? sizedTranches.filter((t) => t.shares > 0) : sizedTranches)
    .map(({ labelPrefix, labelSuffix, ...spec }, idx) => ({
      ...spec,
      label: `${labelPrefix} ${idx + 1} · ${labelSuffix}`,
      pct: owned && totalShares > 0 ? Math.round((spec.shares / totalShares) * 100) : spec.pct,
      triggerText: `At or above ${formatPricePlain(spec.triggerPrice)}`,
      estInr: spec.shares > 0 ? roundRupees(spec.shares * spec.triggerPrice) : 0,
    }));

  const maxBookPct = owned
    ? (totalShares > 0 ? Math.round((bookedShares / totalShares) * 100) : 0)
    : 100 - coreFloorPct;
  const coreHoldPct = 100 - maxBookPct;
  const coreShares = owned ? totalShares - bookedShares : 0;
  const trancheCount = profitTranches.length;
  const trancheWord = trancheCount === 1 ? 'tranche' : 'tranches';

  const firstStepName = profitTranches[0]?.label.split(' · ')[0] || '';
  const taxNudge = firstStepName && taxInfo && !taxInfo.isLongTerm && taxInfo.daysToLowerTax <= 60
    ? `Within ${taxInfo.daysToLowerTax} days of 1-year lower tax (12.5% vs 20%) — consider waiting before ${firstStepName} unless price breaks ${formatPricePlain(priceZones.safetyFloorPrice)}.`
    : '';

  let profitSummary;
  if (owned && bookedShares === 0) {
    profitSummary = isCaution
      ? `Follow Your Exact Next Steps to reduce ${symbol}. This small holding has no extra slice for a staged ladder.`
      : `Keep holding ${symbol}. No profit booking is needed while this stake stays inside the ${targetMaxPct}% safe size.`;
  } else if (isCaution) {
    profitSummary = `Reduce up to ${maxBookPct}% in ${trancheCount} calm ${trancheWord} starting at ${formatPricePlain(book1Price)} — never dump 100% in one shot, and keep a ${coreHoldPct}% tracker stake.`;
  } else if (reduceCopy) {
    profitSummary = `Reduce up to ${maxBookPct}% in ${trancheCount} staged ${trancheWord} as ${symbol} rises, starting at ${formatPricePlain(book1Price)} — below your average buy price (${formatPricePlain(avgBuyPrice)}), so the first slice sells at a loss. Keep ${coreHoldPct}% as a long-term core stake.`;
  } else {
    profitSummary = `Book up to ${maxBookPct}% in ${trancheCount} staged ${trancheWord} as ${symbol} rises, starting at ${formatPricePlain(book1Price)}, and keep ${coreHoldPct}% as a long-term core stake.`;
  }

  let coreWhy;
  if (isCaution) {
    coreWhy = 'Keeps a small tracker stake so you can watch for a recovery without holding a large weak position.';
  } else if (owned && bookedShares === 0) {
    coreWhy = 'Nothing to sell at the sell line, so this whole stake stays as your long-term core.';
  } else if (reduceCopy) {
    coreWhy = 'Keeps a right-sized long-term stake after shrinking the oversized part.';
  } else {
    coreWhy = 'Keeps you participating in long-term compounding after booking partial profits along the way.';
  }

  const profitLadder = {
    title: reduceCopy ? 'Reduce' : 'Profit-Booking',
    tabLabel: owned && bookedShares === 0
      ? 'Hold'
      : `${reduceCopy ? 'Reduce' : 'Profit-Booking'} (${maxBookPct}% max)`,
    coreWhy,
    showCore: !(isCaution && owned && bookedShares === 0),
    summary: profitSummary,
    maxBookPct,
    coreHoldPct,
    coreShares,
    coreEstInr: owned && coreShares > 0 ? roundRupees(coreShares * (currentPrice || 0)) : 0,
    trailPrice: priceZones.safetyFloorPrice,
    taxNudge,
    tranches: profitTranches,
  };

  // --- 2. Staggered Buying Ladder (3 price-triggered tranches) ---
  const roomInr = owned ? Math.max(0, targetValueMaxInr - ownedValue) : targetValueMaxInr;
  const scaledBudget = roundRupees(roomInr * (marketMood?.buyMultiplier || 1));
  const deployBudgetInr = effectiveCashInr > 0
    ? roundRupees(Math.min(effectiveCashInr, scaledBudget))
    : 0;

  const { buy1Price, buy2Price, buy3Price, buyLow, buyHigh, inRange } = buyLadderPrices(
    priceZones,
    currentPrice,
    isOverheated,
  );
  const waitForBuyRange = !inRange;

  const buySplits = [30, 35, 35];
  const buySpecs = buyHigh > 0
    ? [
      {
        id: 'buy-1',
        label: isOverheated ? 'Buy 1 · Starter on mild dip' : 'Buy 1 · Starter tranche',
        pct: buySplits[0],
        ...buyStepTrigger(buy1Price, { near: !(waitForBuyRange || isOverheated) }),
        purpose: waitForBuyRange
          ? 'Waits for the add range from dated analyst targets.'
          : (isOverheated
            ? 'Avoids chasing overheated prices while still getting a starter seat.'
            : (above200
              ? 'Opens or adds a calm starter position so you do not miss a steady rally.'
              : (hasOneYearAverage
                ? 'Starts a small position in steps while today’s price is still below its 1-year average.'
                : 'Starts a small position in steps while the longer price average is not available.'))),
        pauseIf: `Pause if ${symbol} breaks below ${formatPricePlain(priceZones.safetyFloorPrice)} on weak results.`,
      },
      {
        id: 'buy-2',
        label: 'Buy 2 · Normal pullback',
        pct: buySplits[1],
        triggerPrice: buy2Price,
        triggerText: formatPriceRange(null, buy2Price),
        purpose: 'Lowers your average buy price during routine market pullbacks.',
        pauseIf: `Skip if total stake in ${symbol} would cross the ${targetMaxPct}% safe size.`,
      },
      {
        id: 'buy-3',
        label: 'Buy 3 · Deeper value dip',
        pct: buySplits[2],
        triggerPrice: buy3Price,
        triggerText: buyLow && buyLow < buy3Price
          ? `Between ${formatPricePlain(buyLow)} and ${formatPricePlain(buy3Price)}`
          : formatPriceRange(null, buy3Price),
        purpose: 'Keeps cash ready to accumulate at a real discount during broad dips.',
        pauseIf: `Cancel if price closes below ${formatPricePlain(priceZones.safetyFloorPrice)} for several days.`,
      },
    ]
    : [];

  const buyTranches = buySpecs.map((spec) => {
    const rawAmount = deployBudgetInr > 0 ? tradeRupees(deployBudgetInr * (spec.pct / 100)) : 0;
    const amountInr = rawAmount >= (spec.triggerPrice || currentPrice || 0) ? rawAmount : 0;
    const shares = amountInr > 0 && spec.triggerPrice > 0
      ? Math.max(0, Math.floor(amountInr / spec.triggerPrice))
      : 0;
    return {
      ...spec,
      amountInr,
      shares,
    };
  });

  const buyRangeLabel = formatPriceRange(buyLow, buyHigh);
  const buyLadder = {
    summary: buyRangeLabel
      ? `Add only in ${buyRangeLabel}, from the published low up to the mean divided by 1.10. Split planned adds across 3 price-triggered tranches (30% / 35% / 35%) while staying under the ${targetMaxPct}% safe limit.`
      : 'No add range is shown.',
    deployBudgetInr,
    tranches: buyTranches,
  };

  return {
    defaultTab: owned ? 'profit' : 'buy',
    profitLadder,
    buyLadder,
  };
}

/**
 * Main entry point: builds the full Deep Analysis strategy plan for one stock.
 */
export function buildDeepAnalysisPlan({
  stock,
  holding = null,
  totalPortfolioInr = 0,
  cashAvailableInr = null,
  riskStyle = 'balanced',
  scoreRow = null,
  regime = null,
  taxLot = null,
  tradebookLots = null,
  kiteResults = null,
  corporateActions = null,
  realizedLongTermGainInr = null,
  dailyBreadth = null,
  hidePersonalAmounts = false,
  allowSellBelowAverage = false,
  analystBrief = null,
  asOf = null,
  portfolioValue = null,
  ratingCap = null,
  userCap = null,
  peers = [],
  profitBookingEnabled = false,
  snapshotContext = null,
} = {}) {
  if (!stock || !stock.found) return null;

  const sourceStock = stock;
  stock = stockWithAdjustedPrices(sourceStock);
  if (!sourceStock.marketSession) holding = holdingWithAdjustedAverage(holding, sourceStock);
  const businessType = businessTypeFromStock(sourceStock);
  const stockInput = buildStockInput({
    symbol: sourceStock.symbol,
    businessType,
    holding,
    stock: sourceStock,
    portfolioValue: portfolioValue ?? totalPortfolioInr,
    ratingCap,
    userCap,
    brief: analystBrief,
    asOf: asOf || sourceStock.marketSession?.asOf || new Date().toISOString().slice(0, 10),
    context: snapshotContext,
  });
  if (stockInput.snapshot && stock.fundamentals) {
    const datedFundamentals = Object.fromEntries(Object.entries(stock.fundamentals).filter(([key]) => {
      const metric = stockInput.metrics[key];
      return !metric || (metric.evidenceStatus ?? metric.status) === 'ok';
    }));
    stock = {
      ...stock,
      fundamentals: { ...datedFundamentals, ...priceToFiledBook(sourceStock, stockInput) },
    };
  }

  const brokerPrice = stockInput.snapshot
    ? (stockInput.snapshot.executionPrice.source === 'broker' ? stockInput.price : null)
    : num(holding?.price);
  // Practice-lake closes are unadjusted. HDFCBANK still prints ~₹1995 there after the split.
  if (!stockInput.snapshot && String(stock.source || '').toUpperCase() === 'DUCKDB_LAKE' && !(brokerPrice > 0)) {
    return null;
  }

  const fmtPersonalInr = (value) => (hidePersonalAmounts ? '₹••••' : formatInrPlain(value));
  const symbol = String(stock.symbol || '').toUpperCase();
  const profile = RISK_PROFILES[riskStyle] || RISK_PROFILES.balanced;
  const yearsRequested = Math.max(1, Math.round(num(stock.yearsRequested, 10)));
  const history = resolveHistoryWindow(stock, yearsRequested);
  const fallbackSeriesPrice = Array.isArray(stock.recentSeries) && stock.recentSeries.length
    ? num(stock.recentSeries[0]?.raw_close ?? stock.recentSeries[0]?.split_adj_close ?? stock.recentSeries[0]?.close, 0)
    : 0;
  const stockHistoryPrice = num(stock.last_raw_close) || fallbackSeriesPrice || 0;
  const currentPrice = stockInput.snapshot
    ? stockInput.price
    : ((brokerPrice != null && brokerPrice > 0) ? brokerPrice : stockHistoryPrice);

  // If live broker price diverges from historical close (e.g., corporate bonus/split or offline fallback),
  // align historical reference prices to the live broker price so zones and share counts stay accurate.
  const priceScale = (!stockInput.snapshot && brokerPrice != null && brokerPrice > 0 && stockHistoryPrice > 0
    && Math.abs(brokerPrice - stockHistoryPrice) / brokerPrice > 0.1)
    ? (brokerPrice / stockHistoryPrice)
    : 1;
  const alignedStock = priceScale === 1
    ? stock
    : {
      ...stock,
      last_raw_close: brokerPrice,
      sma50: num(stock.sma50) > 0 ? num(stock.sma50) * priceScale : stock.sma50,
      sma200: num(stock.sma200) > 0 ? num(stock.sma200) * priceScale : stock.sma200,
      sma252: num(stock.sma252) > 0 ? num(stock.sma252) * priceScale : stock.sma252,
    };

  const recentRaw = deriveRecentStats(stock.recentSeries, stockHistoryPrice || currentPrice);
  const recent = priceScale === 1
    ? recentRaw
    : {
      ...recentRaw,
      high52w: recentRaw.high52w > 0 ? recentRaw.high52w * priceScale : null,
      low52w: recentRaw.low52w > 0 ? recentRaw.low52w * priceScale : null,
    };
  const marketMood = translateMarketRegime(regime?.regime);

  // Live plans use the web quote for price-sensitive checks. Historical-only callers
  // retain the original recommendation scoring basis.
  const ratingUsesHistoryClose = !stockInput.snapshot && priceScale === 1 && stockHistoryPrice > 0;
  const ratingPrice = ratingUsesHistoryClose ? stockHistoryPrice : currentPrice;
  const ratingStock = ratingUsesHistoryClose ? stock : alignedStock;
  const ratingRecent = ratingUsesHistoryClose
    ? deriveRecentStats(stock.recentSeries, stockHistoryPrice)
    : recent;

  // 1. Score the stock across 5–6 plain-English pillars
  const {
    checks, displayChecks, displayCoverage, provisionalScore, providerScoredCount,
    raw,
    overallScore,
    decisionScore,
    scoredChecksCount,
    coverage,
    businessType: ratingBusinessType,
    scoreWeights,
  } = scoreHealthAndOverall({
    stock: ratingStock,
    reportedStock: sourceStock,
    currentPrice: ratingPrice,
    history,
    recent: ratingRecent,
    scoreRow,
    riskStyle,
    peers,
    asOfToday: asOf || stock?.end_date || null,
  });

  // Determine overall Good / Mixed / Be Careful verdict
  const ratingBlocked = Boolean(stockInput.snapshot && overallScore == null);
  const verdictTaste = VERDICT_TASTE[tasteId(riskStyle)];
  const safetyScore = checks.find((check) => check.id === 'safety')?.score;
  const carefulSafetyOk = verdictTaste.safetyMin == null
    || safetyScore == null
    || safetyScore >= verdictTaste.safetyMin;
  let verdictCode = 'mixed';
  if (ratingBlocked || decisionScore == null) {
    verdictCode = 'mixed';
  } else if (decisionScore >= verdictTaste.goodMin && carefulSafetyOk) {
    verdictCode = 'good';
  } else if (decisionScore < verdictTaste.cautionBelow) {
    verdictCode = 'caution';
  } else {
    verdictCode = 'mixed';
  }

  const verdictMeta = ratingBlocked ? {
    label: 'Rating unavailable',
    headline: `More evidence is needed to rate ${symbol}`,
    summary: 'The scored areas below show the evidence available so far.',
  } : {
    good: {
      label: 'Good',
      headline: `${symbol} looks healthy and steady right now`,
      summary: raw.cagr != null
        ? (raw.above200
          ? `Strong long-term track record (+${raw.cagr.toFixed(1)}%/yr) with buyers supporting the price above its 1-year average.`
          : `Strong long-term track record (+${raw.cagr.toFixed(1)}%/yr). The overall score is Good. Price Direction still shows today’s price against its 1-year average.`)
        : (raw.above200
          ? 'Buyers are supporting the price above its 1-year average.'
          : (raw.sma200 > 0
            ? 'The overall score is Good. Check Price Direction for today’s price against its 1-year average.'
            : 'The overall score is Good. A longer price average is not available yet.')),
    },
    mixed: {
      label: 'Mixed — Watch Carefully',
      headline: `${symbol} has both strengths and warning signs`,
      summary: !raw.above200
        ? (raw.sma200 > 0
          ? `The overall score is Mixed. Price Direction still shows today’s price against its 1-year average.`
          : 'The overall score is Mixed. A longer price average is not available yet.')
        : `Decent business track record, though either recent price heat or bumpiness means you should size carefully and not overpay.`,
    },
    caution: {
      label: 'Be Careful (Weak / Risky)',
      headline: `${symbol} is weak or high-risk right now`,
      summary: raw.above200 || raw.above50
        ? (raw.sma200 > 0
          ? `The overall score is weak${raw.absDd != null ? ` (${Math.round(raw.absDd)}% worst drop)` : ''}. Price Direction still shows today’s price against its 1-year average. Protect your capital instead of putting fresh money at risk.`
          : `The overall score is weak${raw.absDd != null ? ` (${Math.round(raw.absDd)}% worst drop)` : ''}. A longer price average is not available yet. Protect your capital instead of putting fresh money at risk.`)
        : `Weak recent trend or thin reward for the bumps (${Math.round(raw.absDd)}% worst drop). Protect your capital instead of putting fresh money at risk.`,
    },
  }[verdictCode];

  // One overall rating that sits beside the health-check heading, derived
  // from the same overall score and coloured with the same verdict tone.
  const totalChecksCount = checks.length;
  const filingChecksMissing = !stock?.fundamentals || checks.some((c) => (
    c.hasData === false && !['growth', 'trend', 'safety', 'reward', 'timing', 'buyability', 'peerRank'].includes(c.id)
  ));
  const coverageNote = `Coverage ${coverage.coverageUsed} / ${coverage.coverageApplicable}.`;
  const missingPublicationDates = stockInput.snapshot && Object.values(stockInput.metrics).some(
    (metric) => metric.status === 'missing' && metric.value != null && !metric.asOf,
  );
  const basisNote = scoredChecksCount < totalChecksCount
    ? (filingChecksMissing && !stock?.fundamentals
      ? `${coverageNote} Based on ${scoredChecksCount} of ${totalChecksCount} checks (price history only; unsynced filings excluded).`
      : `${coverageNote} Based on ${scoredChecksCount} of ${totalChecksCount} checks.`)
    : (checks.some((c) => c.hasData !== false && !['growth', 'trend', 'safety', 'reward', 'timing', 'peerRank'].includes(c.id))
      ? `${coverageNote} Based on all ${totalChecksCount} checks (price history + company filings).`
      : `${coverageNote} Based on all ${totalChecksCount} checks (price history only).`);
  const overallRating = (() => {
    if (overallScore == null && provisionalScore != null) {
      return {
        score: provisionalScore, label: `Provisional — ${scoreLabel(provisionalScore).label}`, tone: 'mixed',
        provisional: true, verifiedScore: null, verifiedCoverage: coverage,
        summary: `${displayCoverage.coverageUsed} of ${displayCoverage.coverageApplicable} applicable checks scored, including ${providerScoredCount} fresh provider-based checks.`,
        basisNote: `Verified coverage: ${coverage.coverageLabel}. Provider observations are dated but lack confirmed filing publication dates. Current research rating only; filing-based trade sizing remains paused.`,
        scoredChecksCount: displayCoverage.coverageUsed, totalChecksCount, ...displayCoverage,
      };
    }
    if (overallScore == null) {
      return {
        score: null,
        label: 'Not enough data',
        tone: 'mixed',
        summary: sourceStock?.marketSession && ratingBusinessType === 'unknown'
          ? 'Business classification is unverified. A full company rating requires a verified business type and company-specific checks.'
          : coverage.coverageApplicable === 0
          ? 'There are no applicable checks to score.'
          : `${displayCoverage.coverageUsed} of ${displayCoverage.coverageApplicable} applicable checks scored. At least ${Math.ceil(displayCoverage.coverageApplicable * MIN_SCORE_COVERAGE)} are needed for an overall rating.`,
        scoredChecksCount: displayCoverage.coverageUsed,
        totalChecksCount,
        availableEvidenceScore: displayCoverage.coverageUsed > 0
          ? weightedScore(displayChecks, ratingBusinessType) : null,
        missingCheckTitles: displayChecks.filter(check => checkIsApplicable(check) && !checkIsUsed(check)).map(check => check.title),
        basisNote: providerScoredCount > 0
          ? `Includes ${providerScoredCount} provisional provider-based checks; verified coverage ${coverage.coverageLabel}. Other metrics still lack usable evidence.`
          : missingPublicationDates
          ? 'Some company figures were excluded because they lacked confirmed publication dates or a fresh, sourced provider observation.'
          : basisNote,
        ...displayCoverage,
      };
    }
    if (verdictCode === 'good') {
      return overallScore >= 80
        ? { score: overallScore, label: 'Excellent', tone: verdictCode, summary: 'Very strong overall — most checks below are working in your favour.', scoredChecksCount, totalChecksCount, basisNote, ...coverage }
        : { score: overallScore, label: 'Good', tone: verdictCode, summary: 'Solid overall — the strengths outweigh the warning signs.', scoredChecksCount, totalChecksCount, basisNote, ...coverage };
    }
    if (verdictCode === 'caution') {
      return overallScore >= 45
        ? { score: overallScore, label: 'Weak', tone: verdictCode, summary: 'Weak overall — more warning signs than strengths, so protect your money first.', scoredChecksCount, totalChecksCount, basisNote, ...coverage }
        : { score: overallScore, label: 'Very weak', tone: verdictCode, summary: 'Poor overall — avoid fresh buying and protect the money you already have.', scoredChecksCount, totalChecksCount, basisNote, ...coverage };
    }
    return overallScore >= 55
      ? { score: overallScore, label: 'Fair', tone: verdictCode, summary: 'Mixed overall — there are real strengths, but you should proceed carefully.', scoredChecksCount, totalChecksCount, basisNote, ...coverage }
      : { score: overallScore, label: 'Mixed', tone: verdictCode, summary: 'Mixed overall — neither clearly strong nor clearly weak, so size carefully.', scoredChecksCount, totalChecksCount, basisNote, ...coverage };
  })();

  const researchRating = overallScore == null
    ? (buildCoreResearchRating({ stock: sourceStock, checks, businessType: ratingBusinessType, price: stockInput.price })
      || buildLimitedEvidenceRating({ stock: sourceStock, checks, businessType: ratingBusinessType, price: stockInput.price }))
    : null;

  // 2. Position sizing & rupee base
  const ownedShares = Math.max(0, num(holding?.quantity, 0) || 0);
  const ownedValue = ownedShares > 0
    ? (stockInput.snapshot ? (currentPrice > 0 ? ownedShares * currentPrice : 0)
      : (num(holding?.value) || (currentPrice > 0 ? ownedShares * currentPrice : 0)))
    : 0;
  const owned = ownedShares > 0 && ownedValue > 0;
  const avgBuyPrice = num(holding?.averagePrice);
  const investedValue = owned
    ? (num(holding?.investedValue) || (avgBuyPrice != null ? avgBuyPrice * ownedShares : null))
    : null;
  const profitLossInr = owned && investedValue != null ? Math.round(ownedValue - investedValue) : num(holding?.pnl);
  const profitLossPct = owned && investedValue > 0 && profitLossInr != null
    ? Math.round((profitLossInr / investedValue) * 1000) / 10
    : null;
  const waitForAverageAvailable = Boolean(
    owned
    && verdictCode === 'caution'
    && avgBuyPrice != null
    && avgBuyPrice > 0
    && currentPrice > 0
    && currentPrice < avgBuyPrice,
  );
  const waitingForAverage = waitForAverageAvailable && !allowSellBelowAverage;

  const missingPortfolio = snapshotContext && !(num(totalPortfolioInr) > 0);
  const portfolioBaseInr = snapshotContext ? Math.max(0, num(totalPortfolioInr) || 0) : Math.max(
    50000,
    Math.round(num(totalPortfolioInr) > 0 ? num(totalPortfolioInr) : (ownedValue > 0 ? Math.max(ownedValue * 5, 500000) : 500000)),
  );
  const effectiveCashInr = Math.max(
    0,
    Math.round(
      cashAvailableInr != null && num(cashAvailableInr) != null
        ? num(cashAvailableInr)
        : snapshotContext ? 0 : portfolioBaseInr * profile.defaultCashShare,
    ),
  );
  const currentWeightPct = owned && portfolioBaseInr > 0
    ? Math.round((ownedValue / portfolioBaseInr) * 1000) / 10
    : 0;

  // Volatility & quality adjustment for safe target weight %
  const volFactor = raw.vol > 35 ? 0.72 : (raw.vol > 26 ? 0.88 : 1.05);
  let targetMinPct = 0;
  let targetMaxPct = 0;
  if (verdictCode === 'good') {
    targetMinPct = Math.round(clamp(profile.coreMinPct * volFactor, 2.5, profile.maxSinglePct - 2) * 10) / 10;
    targetMaxPct = Math.round(clamp(profile.coreMaxPct * volFactor, targetMinPct + 2, profile.maxSinglePct) * 10) / 10;
  } else if (verdictCode === 'mixed') {
    targetMinPct = Math.round(clamp(profile.mixedMaxPct * 0.45 * volFactor, 1.5, 4) * 10) / 10;
    targetMaxPct = Math.round(clamp(profile.mixedMaxPct * volFactor, targetMinPct + 1.5, profile.maxSinglePct * 0.6) * 10) / 10;
  } else {
    targetMinPct = 0;
    targetMaxPct = Math.round(clamp(2.0 * volFactor, 0, 2.5) * 10) / 10;
  }

  if (overallScore == null) {
    targetMaxPct = profile.maxSinglePct;
    targetMinPct = Math.min(targetMinPct, targetMaxPct);
  }
  const targetValueMinInr = roundRupees((portfolioBaseInr * targetMinPct) / 100);
  const targetValueMaxInr = roundRupees((portfolioBaseInr * targetMaxPct) / 100);
  const hardCapInr = roundRupees((portfolioBaseInr * profile.maxSinglePct) / 100);

  // 3. Price zones
  const historyYears = num(stock?.trading_days) != null ? num(stock.trading_days) / 252 : history.years;
  const priceZones = applyTask6PriceZones(
    buildPriceZones(currentPrice, raw.sma50, raw.sma200, recent),
    {
      brief: analystBrief,
      symbol,
      asOf: asOf || new Date().toISOString().slice(0, 10),
      historyYears,
    },
  );
  const taxAsOf = asOf || (stock.end_date ? String(stock.end_date).slice(0, 10) : new Date().toISOString().slice(0, 10));
  const openLots = lotsForHolding({
    symbol,
    holdingQuantity: owned ? ownedShares : null,
    tradebookLots: tradebookLots ?? (Array.isArray(taxLot?.lots) ? taxLot.lots : (taxLot?.acquiredOn ? [taxLot] : null)),
    kiteResults,
    corporateActions,
    asOf: taxAsOf,
  });
  const taxInfo = openLots.length ? taxInfoFromLots(openLots, taxAsOf, EQUITY_DELIVERY) : null;
  const standing = checks.find(check => check.id === 'peerRank');
  if (standing?.switchDecision) {
    standing.switchScenario = peerSwitchScenario(standing.switchDecision, {
      quantity: stockInput.heldQty, sellableQty: stockInput.sellableQty, price: stockInput.price,
      lots: openLots, asOf: String(sourceStock.marketSession?.asOf || taxAsOf).slice(0, 10), realizedLongTermGainInr,
      blocked: actionAdviceBlocked(stockInput) || (waitingForAverage && !allowSellBelowAverage),
    });
  }

  // 4. Concrete Action Decision + Amount Range + Next Steps
  const isOverheated = raw.rsi >= 70;
  const buyGate = buyLadderPrices(priceZones, currentPrice, isOverheated);
  let action;
  let amountRange;
  let nextSteps = [];

  if (owned) {
    if (verdictCode === 'caution') {
      // Owned & weak/risky -> Staggered reduction (never 100% panic exit)
      const sellLow = roundRupees(ownedValue * 0.4);
      const sellHigh = Math.max(sellLow, roundRupees(ownedValue * 0.75));
      const cautionSharePrice = waitingForAverage ? avgBuyPrice : currentPrice;
      const sh = sharesRange(sellLow, sellHigh, cautionSharePrice);
      const tranches = splitIntoTranches(sellLow, sellHigh, [0.4, 0.35, 0.25]);
      action = waitingForAverage
        ? {
          code: 'sell',
          badge: 'Wait for your average',
          title: `Wait to sell ${symbol} until the price is back at your average`,
          subtitle: `Today’s price (${formatPricePlain(currentPrice)}) is below your average buy price (${formatPricePlain(avgBuyPrice)}). Selling now would lock in a loss. Wait for a bounce to ${formatPricePlain(avgBuyPrice)} before selling the first slice.`,
          tone: 'caution',
        }
        : {
          code: 'sell',
          badge: 'Trim or Exit',
          title: 'Reduce your holding on strength',
          subtitle: `This stock looks weak right now. Free up ${fmtPersonalInr(sellLow)} to ${fmtPersonalInr(sellHigh)} instead of holding a large risky position.`,
          tone: 'caution',
        };
      amountRange = {
        kind: 'sell',
        label: 'Suggested amount to sell',
        minInr: sellLow,
        maxInr: sellHigh,
        minShares: sh.minShares,
        maxShares: Math.min(Math.round(ownedShares), sh.maxShares || Math.round(ownedShares)),
        sharePrice: cautionSharePrice,
        note: taxInfo && !taxInfo.isLongTerm && taxInfo.daysToLowerTax <= 60
          ? `Only ${taxInfo.daysToLowerTax} days left for lower long-term tax — if you are in profit, consider waiting for the 1-year mark unless price breaks ${formatPricePlain(priceZones.safetyFloorPrice)}.`
          : 'Sell in 2–3 calm pieces on green days rather than dumping everything in panic.',
      };
      const bounceTrigger = roundPrice(currentPrice * 1.05);
      const firstTrigger = waitingForAverage ? avgBuyPrice : priceZones.currentPrice;
      const secondTrigger = waitingForAverage
        ? Math.max(bounceTrigger || 0, avgBuyPrice)
        : bounceTrigger;
      const bounceRaisedToAverage = waitingForAverage && secondTrigger > (bounceTrigger || 0);
      nextSteps = [
        {
          stepNumber: 1,
          actionLabel: waitingForAverage ? 'Wait, then sell first slice' : 'Sell first slice',
          timing: waitingForAverage ? 'When price is back at your average' : 'At today’s price',
          triggerPrice: firstTrigger,
          triggerText: waitingForAverage
            ? `At or above ${formatPricePlain(avgBuyPrice)}`
            : `Near ${formatPricePlain(priceZones.currentPrice)} or higher`,
          amountMinInr: tranches[0].minInr,
          amountMaxInr: tranches[0].maxInr,
          ...sharesRange(tranches[0].minInr, tranches[0].maxInr, firstTrigger),
          reason: waitingForAverage
            ? 'Selling below your average would lock in a loss. Wait until the price is back to what you paid.'
            : 'Immediately lowers your exposure so one bad earnings week cannot hurt your portfolio.',
          cancelIf: raw.above200
            ? 'Pause selling only if strong business news improves this weak overall score.'
            : (raw.sma200 > 0
              ? `Pause selling only if the stock climbs back above its 1-year average (${formatPricePlain(priceZones.avg200)}) with strong business news.`
              : 'Pause selling only if strong business news improves this weak overall score.'),
        },
        {
          stepNumber: 2,
          actionLabel: 'Sell second slice on bounce',
          timing: 'When the trigger price is reached',
          triggerPrice: secondTrigger,
          triggerText: `If price bounces toward ${formatPricePlain(secondTrigger)}`,
          amountMinInr: tranches[1].minInr,
          amountMaxInr: tranches[1].maxInr,
          ...sharesRange(tranches[1].minInr, tranches[1].maxInr, secondTrigger),
          reason: bounceRaisedToAverage
            ? `Uses a rebound back to at least your average buy price (${formatPricePlain(avgBuyPrice)}) instead of selling at the bottom.`
            : 'Uses temporary rebounds to exit at a better price instead of selling at the bottom.',
          cancelIf: `If price falls to the review level (${formatPricePlain(priceZones.safetyFloorPrice)}), recheck the company. This line is not an automatic sale.`,
        },
        {
          stepNumber: 3,
          actionLabel: 'Move freed cash to a stronger stock',
          timing: 'After selling',
          triggerPrice: null,
          triggerText: 'Check "Find Strong Stocks" tab',
          amountMinInr: tranches[2].minInr,
          amountMaxInr: tranches[2].maxInr,
          minShares: 0,
          maxShares: 0,
          reason: 'Put the freed rupees into a steady, growing business instead of leaving capital trapped in a weak stock.',
          cancelIf: 'Keep the cash in your account if the overall market mood turns sharply fearful.',
        },
      ];
    } else if (ownedValue > targetValueMaxInr) {
      // Owned & above the printed safe size for this rating -> trim back into the band
      const trimTrigger = sellTriggerPrice(currentPrice, priceZones.trimReviewPrice);
      const waitingForSellLine = currentPrice < priceZones.trimReviewPrice;
      const valueAtTrim = currentPrice > 0 ? ownedValue * (trimTrigger / currentPrice) : ownedValue;
      const { trimLow, trimHigh } = trimBandAmounts(valueAtTrim, targetValueMinInr, targetValueMaxInr);
      const sh = sharesRange(trimLow, trimHigh, trimTrigger);
      const sellLineName = analystSellLine(analystBrief, symbol) > 0 ? 'analyst sell line' : 'sell line';
      const tranches = splitIntoTranches(trimLow, trimHigh, [0.5, 0.5]);
      const overHardCap = ownedValue > hardCapInr;

      const trimBelowCost = avgBuyPrice > 0 && trimTrigger < avgBuyPrice;
      action = {
        code: 'trim',
        badge: trimBelowCost ? 'Trim Some (Reduce Size)' : 'Trim Some (Book Partial Profit)',
        title: `Keep ${symbol}, but trim the oversized portion`,
        subtitle: `${overHardCap
          ? `This stock is ${currentWeightPct.toFixed(1)}% of your portfolio — above the ${targetMaxPct}% safe size for this rating and above your ${profile.maxSinglePct}% comfort limit. Selling a slice brings it back toward ${targetMinPct}%–${targetMaxPct}%.`
          : `This stock is ${currentWeightPct.toFixed(1)}% of your portfolio — above the ${targetMaxPct}% safe size for this rating. Selling a slice brings it back toward ${targetMinPct}%–${targetMaxPct}%.`}${waitingForSellLine ? ` Wait for the ${sellLineName} (${formatPricePlain(priceZones.trimReviewPrice)}) before selling.` : ''}`,
        tone: 'mixed',
      };
      amountRange = {
        kind: 'sell',
        label: 'Suggested amount to trim',
        minInr: trimLow,
        maxInr: trimHigh,
        minShares: sh.minShares,
        maxShares: Math.min(Math.round(ownedShares), sh.maxShares),
        sharePrice: trimTrigger,
        note: `After trimming, you will still hold roughly ${fmtPersonalInr(Math.max(0, valueAtTrim - trimHigh))}–${fmtPersonalInr(Math.max(0, valueAtTrim - trimLow))} (${targetMinPct}%–${targetMaxPct}% safe core size). Share counts above assume the first sell-line price. The second half is counted at ${formatPricePlain(Math.max(priceZones.stretchSellPrice, trimTrigger))} in Your Exact Next Steps.`,
      };
      nextSteps = [
        {
          stepNumber: 1,
          actionLabel: waitingForSellLine ? `Wait for the ${sellLineName}, then trim the first half` : 'Trim first half into strength',
          timing: waitingForSellLine ? 'Only if price reaches the sell line' : 'On any strong up-day',
          triggerPrice: trimTrigger,
          triggerText: `At or above ${formatPricePlain(trimTrigger)}`,
          amountMinInr: tranches[0].minInr,
          amountMaxInr: tranches[0].maxInr,
          ...sharesRange(tranches[0].minInr, tranches[0].maxInr, trimTrigger),
          reason: waitingForSellLine
            ? `Today’s price is still below the ${sellLineName} (${formatPricePlain(priceZones.trimReviewPrice)}). Wait for that line before selling the extra slice.`
            : 'Brings single-stock risk down without giving up your long-term winning seat.',
          cancelIf: 'Skip this step if you already raised your single-stock comfort limit to Growth-Focused.',
        },
        {
          stepNumber: 2,
          actionLabel: 'Trim second half at higher target',
          timing: 'When the trigger price is reached',
          triggerPrice: Math.max(priceZones.stretchSellPrice, trimTrigger),
          triggerText: `At or above ${formatPricePlain(Math.max(priceZones.stretchSellPrice, trimTrigger))}`,
          amountMinInr: tranches[1].minInr,
          amountMaxInr: tranches[1].maxInr,
          ...sharesRange(tranches[1].minInr, tranches[1].maxInr, Math.max(priceZones.stretchSellPrice, trimTrigger)),
          reason: 'Rewards patience by selling the rest of the extra slice only if the stock rallies further.',
          cancelIf: `Cancel if the stock drops back to ${formatPricePlain(priceZones.normalBuyLow)} and its portfolio share falls back inside ${targetMinPct}%–${targetMaxPct}%.`,
        },
        {
          stepNumber: 3,
          actionLabel: 'Keep your core stake untouched',
          timing: 'Long term',
          triggerPrice: priceZones.safetyFloorPrice,
          triggerText: `Review if price falls to ${formatPricePlain(priceZones.safetyFloorPrice)}`,
          amountMinInr: Math.max(0, roundRupees(valueAtTrim - trimHigh)),
          amountMaxInr: Math.max(0, roundRupees(valueAtTrim - trimLow)),
          ...sharesRange(Math.max(0, valueAtTrim - trimHigh), Math.max(0, valueAtTrim - trimLow), trimTrigger),
          reason: 'Lets a quality business keep compounding for you while your portfolio stays balanced.',
          cancelIf: `Re-check company results if price falls below ${formatPricePlain(priceZones.safetyFloorPrice)}.`,
        },
      ];
    } else if (verdictCode === 'good' && ownedValue < targetValueMinInr * 0.92 && effectiveCashInr >= Math.max(2000, currentPrice)) {
      // Owned, good stock, and underweight -> Add in steps (or wait for dip if overheated)
      const roomLow = Math.max(roundRupees(targetValueMinInr - ownedValue), roundRupees(portfolioBaseInr * 0.015));
      const roomHigh = Math.max(roomLow, roundRupees(targetValueMaxInr - ownedValue));
      const scaledLow = roundRupees(Math.min(effectiveCashInr, roomLow * marketMood.buyMultiplier));
      const scaledHigh = roundRupees(Math.min(effectiveCashInr, Math.max(scaledLow, roomHigh * marketMood.buyMultiplier)));
      const sh = sharesRange(scaledLow, scaledHigh, currentPrice);
      const tranches = splitIntoTranches(scaledLow, scaledHigh, isOverheated ? [0.25, 0.40, 0.35] : [0.40, 0.35, 0.25]);

      action = isOverheated
        ? {
          code: 'buy_wait_dip',
          badge: 'Hold Now · Add on a Dip',
          title: `Good stock, but wait for a cooler price to add more`,
          subtitle: `You currently hold ${currentWeightPct.toFixed(1)}%, below your safe ${targetMinPct}%–${targetMaxPct}% range. Because recent buying is overheated, set fixed-price buy orders (limit orders) slightly below today’s price.`,
          tone: 'good',
        }
        : {
          code: 'add',
          badge: 'Buy More in Steps',
          title: `Gradually add to your ${symbol} position`,
          subtitle: `This is a healthy stock and your current holding (${currentWeightPct.toFixed(1)}%) still has comfortable room up to ${targetMaxPct}%. Add in 3 spaced steps.`,
          tone: 'good',
        };
      amountRange = {
        kind: 'buy',
        label: 'Suggested amount to add',
        minInr: scaledLow,
        maxInr: scaledHigh,
        minShares: sh.minShares,
        maxShares: sh.maxShares,
        note: `Keeps your total stake inside the safe ${fmtPersonalInr(targetValueMinInr)}–${fmtPersonalInr(targetValueMaxInr)} band.`,
      };
      nextSteps = [
        {
          stepNumber: 1,
          actionLabel: isOverheated ? 'Small starter add on mild pullback' : 'Buy Step 1 now',
          timing: isOverheated ? 'Wait for mild dip' : 'When the trigger price is reached',
          ...buyStepTrigger(buyGate.buy1Price, { near: buyGate.inRange && !isOverheated }),
          amountMinInr: tranches[0].minInr,
          amountMaxInr: tranches[0].maxInr,
          ...sharesRange(tranches[0].minInr, tranches[0].maxInr, buyGate.buy1Price),
          reason: isOverheated
            ? 'Avoids paying peak short-term excitement prices.'
            : (raw.above200
              ? 'Builds your position calmly while the trend is healthy.'
              : (raw.sma200 > 0
                ? 'Builds your position in steps while today’s price is still below its 1-year average.'
                : 'Builds your position in steps while the longer price average is not available.')),
          cancelIf: `Pause if the stock drops below ${formatPricePlain(priceZones.safetyFloorPrice)} on weak results.`,
        },
        {
          stepNumber: 2,
          actionLabel: 'Buy Step 2 on normal dip',
          timing: 'When the trigger price is reached',
          ...buyStepTrigger(buyGate.buy2Price),
          amountMinInr: tranches[1].minInr,
          amountMaxInr: tranches[1].maxInr,
          ...sharesRange(tranches[1].minInr, tranches[1].maxInr, buyGate.buy2Price),
          reason: 'Lowers your average buy price during normal market breathing room.',
          cancelIf: 'Skip if the price rallies sharply above the trim zone without pulling back.',
        },
        {
          stepNumber: 3,
          actionLabel: 'Keep final step for deeper value dip',
          timing: 'When the trigger price is reached',
          ...buyStepTrigger(buyGate.buy3Price),
          amountMinInr: tranches[2].minInr,
          amountMaxInr: tranches[2].maxInr,
          ...sharesRange(tranches[2].minInr, tranches[2].maxInr, buyGate.buy3Price),
          reason: 'Keeps cash ready to buy at a better discount if the broader market dips.',
          cancelIf: `Cancel if price closes below ${formatPricePlain(priceZones.safetyFloorPrice)} for several days.`,
        },
      ];
    } else {
      // Owned & right-sized (Good or Mixed), OR underweight good stock with no ready cash -> Hold & Wait
      const isUnderweightNoCash = verdictCode === 'good' && ownedValue < targetValueMinInr * 0.92 && effectiveCashInr < Math.max(2000, currentPrice);
      const roomToMaxInr = Math.max(0, targetValueMaxInr - ownedValue);
      const dipAddLowRaw = roomToMaxInr > 0
        ? Math.min(roomToMaxInr, tradeRupees(Math.min(effectiveCashInr, roomToMaxInr, Math.max(5000, portfolioBaseInr * 0.015))) || 0)
        : 0;
      const dipAddHighRaw = roomToMaxInr > 0
        ? Math.min(roomToMaxInr, tradeRupees(Math.min(effectiveCashInr, roomToMaxInr, Math.max(dipAddLowRaw, portfolioBaseInr * 0.03))) || dipAddLowRaw)
        : 0;
      const canBuyOneShare = currentPrice > 0 && dipAddHighRaw >= currentPrice;
      const dipAddLow = canBuyOneShare ? dipAddLowRaw : 0;
      const dipAddHigh = canBuyOneShare ? dipAddHighRaw : 0;
      const projectedAtSellLine = currentPrice > 0 && priceZones.trimReviewPrice > 0
        ? ownedValue * (priceZones.trimReviewPrice / currentPrice)
        : ownedValue;
      const projectedExcess = Math.max(0, projectedAtSellLine - targetValueMaxInr);
      const trimSliceHigh = roundedTrimAmount(projectedExcess, projectedAtSellLine);
      const trimSliceLow = trimSliceHigh > 0
        ? Math.min(trimSliceHigh, roundedTrimAmount(projectedExcess * 0.5, trimSliceHigh) || trimSliceHigh)
        : 0;
      const holdFollowUp = dipAddHigh > 0 && trimSliceHigh > 0
        ? `Only add ${fmtPersonalInr(dipAddLow)}–${fmtPersonalInr(dipAddHigh)} on a clear dip, or trim ${fmtPersonalInr(trimSliceLow)}–${fmtPersonalInr(trimSliceHigh)} if a rally would push this stake above the ${targetMaxPct}% safe size.`
        : dipAddHigh > 0
          ? `Only add ${fmtPersonalInr(dipAddLow)}–${fmtPersonalInr(dipAddHigh)} on a clear dip.`
          : trimSliceHigh > 0
            ? `Only trim ${fmtPersonalInr(trimSliceLow)}–${fmtPersonalInr(trimSliceHigh)} if a rally would push this stake above the ${targetMaxPct}% safe size.`
            : 'No add or trim is needed while the stake stays inside that safe size.';

      action = {
        code: 'hold',
        badge: isUnderweightNoCash ? 'Hold · Add Later' : 'Hold & Let It Work',
        title: isUnderweightNoCash
          ? `Hold ${symbol} for now — add more later`
          : `No urgent buy or sell needed for ${symbol} today`,
        subtitle: isUnderweightNoCash
          ? `This stock looks healthy and your current holding (${currentWeightPct.toFixed(1)}%) still has room up to ${targetMaxPct}%, but there is not enough free money for one share right now. Hold steady for now.`
          : `Your position (${currentWeightPct.toFixed(1)}% of your portfolio) is inside the ${targetMinPct}%–${targetMaxPct}% safe size for this rating. Stay patient and act only if price reaches the trigger levels below.`,
        tone: verdictCode === 'good' ? 'good' : 'mixed',
      };
      amountRange = {
        kind: 'hold',
        label: 'What to do today',
        minInr: 0,
        maxInr: 0,
        minShares: 0,
        maxShares: 0,
        note: isUnderweightNoCash
          ? `Keep holding your current ${fmtPersonalInr(ownedValue)} stake. There is not enough free money for one share right now, so add up to ${fmtPersonalInr(Math.max(0, targetValueMaxInr - ownedValue))} only once there is.`
          : `Keep holding your current ${fmtPersonalInr(ownedValue)} stake. ${holdFollowUp}`,
      };
      nextSteps = [
        {
          stepNumber: 1,
          actionLabel: 'Do nothing today — hold steady',
          timing: 'Right now',
          triggerPrice: priceZones.currentPrice,
          triggerText: `Between ${formatPricePlain(priceZones.normalBuyLow)} and ${formatPricePlain(Math.max(priceZones.trimReviewPrice, currentPrice))}`,
          amountMinInr: 0,
          amountMaxInr: 0,
          minShares: 0,
          maxShares: 0,
          reason: 'Most investing mistakes come from over-trading. Your position size is already sensible.',
          cancelIf: 'Review early only if major company news changes the business outlook.',
        },
        {
          stepNumber: 2,
          actionLabel: 'Optional buy only on a meaningful dip',
          timing: 'Only if price pulls back',
          triggerPrice: priceZones.buyRangeHigh || 0,
          triggerText: buyRangeTriggerText(priceZones),
          amountMinInr: dipAddLow,
          amountMaxInr: dipAddHigh,
          ...sharesRange(dipAddLow, dipAddHigh, priceZones.buyRangeHigh || priceZones.strongBuyHigh),
          reason: 'Lets you accumulate more shares only when the market hands you a real discount.',
          cancelIf: `Do not add if your total stake in ${symbol} would cross the ${targetMaxPct}% safe size for this rating.`,
        },
        {
          stepNumber: 3,
          actionLabel: trimSliceHigh > 0
            ? 'Optional partial profit booking on a strong rally'
            : 'No profit booking needed at the sell line',
          timing: 'Only if price surges',
          triggerPrice: priceZones.trimReviewPrice,
          triggerText: `At or above ${formatPricePlain(priceZones.trimReviewPrice)}`,
          amountMinInr: trimSliceLow,
          amountMaxInr: trimSliceHigh,
          ...sharesRange(trimSliceLow, trimSliceHigh, priceZones.trimReviewPrice),
          reason: trimSliceHigh > 0
            ? `A rally to the sell line would push this stake above the ${targetMaxPct}% safe size, so trim only that extra slice.`
            : `Even at the sell line this stake stays inside the ${targetMinPct}%–${targetMaxPct}% safe size, so there is no extra slice to sell.`,
          cancelIf: 'Hold longer if you are within 60 days of crossing the 1-year lower-tax mark.',
        },
      ];
    }
  } else {
    // NOT OWNED YET
    if (verdictCode === 'caution') {
      action = {
        code: 'avoid',
        badge: 'Do Not Buy Right Now',
        title: `Skip ${symbol} for now and protect your cash`,
        subtitle: raw.above200 || raw.above50
          ? `The overall score is weak right now. Better companies are available in "Find Strong Stocks".`
          : `Both trend and risk-reward look weak right now. Better companies are available in "Find Strong Stocks".`,
        tone: 'caution',
      };
      amountRange = {
        kind: 'none',
        label: 'Suggested amount to invest now',
        minInr: 0,
        maxInr: 0,
        minShares: 0,
        maxShares: 0,
        note: raw.above200
          ? 'Keep ₹0 in this stock while the overall score stays weak.'
          : (raw.sma200 > 0
            ? 'Keep ₹0 in this stock until the price climbs back above its 1-year average and steadies.'
            : 'Keep ₹0 in this stock while the overall score stays weak.'),
      };
      nextSteps = [
        {
          stepNumber: 1,
          actionLabel: 'Stay on the sidelines',
          timing: 'Right now',
          triggerPrice: null,
          triggerText: 'Keep ₹0 invested',
          amountMinInr: 0,
          amountMaxInr: 0,
          minShares: 0,
          maxShares: 0,
          reason: raw.above200 || raw.above50
            ? 'A weak overall score is a reason to protect cash instead of buying now.'
            : 'Buying a stock in a downward trend often locks up money for months.',
          cancelIf: raw.above200
            ? 'Re-evaluate if the overall score recovers or major company news improves the outlook.'
            : `Re-evaluate only after ${symbol} stays above ${formatPricePlain(priceZones.avg200)}.`,
        },
        {
          stepNumber: 2,
          actionLabel: 'Compare stronger alternatives',
          timing: 'Today',
          triggerPrice: null,
          triggerText: 'Open "Find Strong Stocks" tab',
          amountMinInr: 0,
          amountMaxInr: 0,
          minShares: 0,
          maxShares: 0,
          reason: 'Look for companies with steady sales growth, low debt, and an upward price trend.',
          cancelIf: 'No action needed if you are happy holding cash.',
        },
      ];
    } else if (verdictCode === 'mixed') {
      // Unowned & Mixed -> Watchlist or tiny starter test
      const canBuyOneShare = currentPrice > 0 && effectiveCashInr >= currentPrice;
      const smallLowRaw = roundRupees(Math.min(effectiveCashInr, Math.max(targetValueMinInr * 0.6, 5000)));
      const smallHighRaw = roundRupees(Math.min(effectiveCashInr, Math.max(smallLowRaw, targetValueMaxInr * marketMood.buyMultiplier)));
      const smallLow = canBuyOneShare ? smallLowRaw : 0;
      const smallHigh = canBuyOneShare ? smallHighRaw : 0;
      const sh = sharesRange(smallLow, smallHigh, currentPrice);
      const tranches = splitIntoTranches(smallLow, smallHigh, [0.4, 0.6]);

      action = {
        code: 'buy_wait_dip',
        badge: 'Watchlist · Small Test Only',
        title: `Keep ${symbol} on your watchlist — or start very small`,
        subtitle: `Signals are mixed right now. Either wait for clearer strength, or limit any test purchase strictly to ${fmtPersonalInr(smallLow)}–${fmtPersonalInr(smallHigh)}.`,
        tone: 'mixed',
      };
      amountRange = {
        kind: canBuyOneShare ? 'buy' : 'none',
        label: 'Maximum starter range (optional)',
        minInr: smallLow,
        maxInr: smallHigh,
        minShares: sh.minShares,
        maxShares: sh.maxShares,
        note: canBuyOneShare
          ? `Capped at ${targetMinPct}%–${targetMaxPct}% of your portfolio until price trend and buying heat both turn clearly green.`
          : `Safe full position size for this stock is ${fmtPersonalInr(targetValueMinInr)}–${fmtPersonalInr(targetValueMaxInr)}. There is not enough free money for one share right now, so no buy amount is suggested yet.`,
      };
      nextSteps = [
        {
          stepNumber: 1,
          actionLabel: 'Wait for a dip (or buy a tiny tracker)',
          timing: 'When the trigger price is reached',
          ...buyStepTrigger(buyGate.buy2Price),
          amountMinInr: tranches[0].minInr,
          amountMaxInr: tranches[0].maxInr,
          ...sharesRange(tranches[0].minInr, tranches[0].maxInr, buyGate.buy2Price),
          reason: 'Keeps risk tiny while you watch how the stock behaves around its average price.',
          cancelIf: `Do not buy if it breaks below ${formatPricePlain(priceZones.safetyFloorPrice)}.`,
        },
        {
          stepNumber: 2,
          actionLabel: 'Add the rest only after clear proof',
          timing: 'After price turns clearly upward',
          triggerPrice: Math.max(priceZones.avg50 || priceZones.currentPrice, priceZones.avg200 || priceZones.currentPrice),
          triggerText: `Once trading steadily above ${formatPricePlain(Math.max(priceZones.avg50 || priceZones.currentPrice, priceZones.avg200 || priceZones.currentPrice))}`,
          amountMinInr: tranches[1].minInr,
          amountMaxInr: tranches[1].maxInr,
          ...sharesRange(tranches[1].minInr, tranches[1].maxInr, currentPrice),
          reason: 'Confirms buyers have returned before you commit the larger piece.',
          cancelIf: 'Skip entirely if quarterly sales or profits weaken.',
        },
      ];
    } else {
      // Unowned & Good -> Buy in 3 steps (or wait for dip if overheated)
      const desiredLow = roundRupees(targetValueMinInr * marketMood.buyMultiplier);
      const desiredHigh = roundRupees(targetValueMaxInr * marketMood.buyMultiplier);
      const canBuyOneShare = currentPrice > 0 && effectiveCashInr >= currentPrice;
      const buyLow = canBuyOneShare ? tradeRupees(Math.min(effectiveCashInr, Math.max(5000, desiredLow))) : 0;
      const buyHigh = canBuyOneShare ? tradeRupees(Math.min(effectiveCashInr, Math.max(buyLow, desiredHigh))) : 0;
      const sh = sharesRange(buyLow, buyHigh, currentPrice);
      const tranches = splitIntoTranches(buyLow, buyHigh, isOverheated ? [0.25, 0.40, 0.35] : [0.40, 0.35, 0.25]);

      action = isOverheated
        ? {
          code: 'buy_wait_dip',
          badge: 'Good Stock · Buy on a Dip',
          title: `Start small on ${symbol}, save most cash for a dip`,
          subtitle: `Long-term numbers are strong, but recent buying is overheated (${formatHeatPlain(raw.rsi)}/100). Put only a small first piece in now and keep 75% for lower prices.`,
          tone: 'good',
        }
        : {
          code: 'buy',
          badge: 'Buy in 3 Steps',
          title: `Start building ${symbol} over 3 calm steps`,
          subtitle: raw.above200
            ? `Healthy growth, supportive upward trend, and balanced buying heat. Spread ${fmtPersonalInr(buyLow)}–${fmtPersonalInr(buyHigh)} across 3 prices instead of buying all in one day.`
            : (raw.sma200 > 0
              ? `The overall score is Good, but today’s price (${formatPricePlain(currentPrice)}) is still below its 1-year average (${formatPricePlain(raw.sma200)}). Spread ${fmtPersonalInr(buyLow)}–${fmtPersonalInr(buyHigh)} across 3 prices instead of buying all in one day.`
              : `The overall score is Good. Spread ${fmtPersonalInr(buyLow)}–${fmtPersonalInr(buyHigh)} across 3 prices instead of buying all in one day.`),
          tone: 'good',
        };
      amountRange = {
        kind: canBuyOneShare ? 'buy' : 'none',
        label: 'Suggested total amount to invest',
        minInr: buyLow,
        maxInr: buyHigh,
        minShares: sh.minShares,
        maxShares: sh.maxShares,
        note: canBuyOneShare
          ? `Fits safely inside ${targetMinPct}%–${targetMaxPct}% of your portfolio.`
          : `Safe full position size for this stock is ${fmtPersonalInr(targetValueMinInr)}–${fmtPersonalInr(targetValueMaxInr)}. There is not enough free money for one share right now, so no buy amount is suggested yet.`,
      };
      nextSteps = [
        {
          stepNumber: 1,
          actionLabel: isOverheated ? 'Small starter buy (25%)' : 'First buy — start your position (40%)',
          timing: 'When the trigger price is reached',
          ...buyStepTrigger(buyGate.buy1Price, { near: buyGate.inRange && !isOverheated }),
          amountMinInr: tranches[0].minInr,
          amountMaxInr: tranches[0].maxInr,
          ...sharesRange(tranches[0].minInr, tranches[0].maxInr, buyGate.buy1Price),
          reason: isOverheated
            ? 'Gets you started with minimal risk if the rally keeps going, while holding back most cash.'
            : 'Gets you invested at a reasonable price without putting all your money in on one day.',
          cancelIf: `Pause if the price jumps more than 5% in a single day — wait for it to cool.`,
        },
        {
          stepNumber: 2,
          actionLabel: 'Second buy — on a normal dip (35%–40%)',
          timing: 'When the trigger price is reached',
          ...buyStepTrigger(buyGate.buy2Price),
          amountMinInr: tranches[1].minInr,
          amountMaxInr: tranches[1].maxInr,
          ...sharesRange(tranches[1].minInr, tranches[1].maxInr, buyGate.buy2Price),
          reason: 'Uses normal weekly pullbacks to lower your average buying cost.',
          cancelIf: `Hold off if the drop happens because of a sudden profit warning or regulatory shock.`,
        },
        {
          stepNumber: 3,
          actionLabel: 'Final buy — deeper value zone (25%–35%)',
          timing: 'When the trigger price is reached',
          ...buyStepTrigger(buyGate.buy3Price),
          amountMinInr: tranches[2].minInr,
          amountMaxInr: tranches[2].maxInr,
          ...sharesRange(tranches[2].minInr, tranches[2].maxInr, buyGate.buy3Price),
          reason: 'Gives you a better long-term entry price if the broader market goes through a rough patch.',
          cancelIf: `Cancel if price stays below ${formatPricePlain(priceZones.safetyFloorPrice)} for more than a week.`,
        },
      ];
    }
  }

  const buyLikeAction = action.code === 'buy' || action.code === 'add' || action.code === 'buy_wait_dip';
  if (buyLikeAction && !buyGate.inRange) {
    const hasBuyRange = priceZones.buyRangeHigh > 0;
    action = {
      ...action,
      code: 'buy_wait_dip',
      badge: hasBuyRange ? 'Wait for the add range' : 'Do not add now',
      title: hasBuyRange
        ? `Wait to add ${symbol} until the price is back in the add range`
        : (priceZones.zoneLabel === 'Above all analyst targets'
          ? `Above all analyst targets for ${symbol}`
          : `Do not add ${symbol} at today’s price`),
      subtitle: hasBuyRange
        ? (currentPrice < priceZones.buyRangeLow
          ? `Today’s price (${formatPricePlain(currentPrice)}) is below the published analyst low. Recheck before adding.`
          : `Today’s price (${formatPricePlain(currentPrice)}) is above the add range ${formatPriceRange(priceZones.buyRangeLow, priceZones.buyRangeHigh)}.`)
        : (priceZones.historyOnly
          ? 'No add range is shown. Price history only, because dated analyst targets are missing, stale, or from fewer than 3 analysts.'
          : (priceZones.zoneState === 'RECHECK'
            ? `Today’s price (${formatPricePlain(currentPrice)}) is below the published analyst low. Recheck before adding.`
            : (priceZones.zoneLabel === 'Above all analyst targets'
              ? 'Above all analyst targets. Do not add.'
              : `Today’s price (${formatPricePlain(currentPrice)}) is outside the add range.`))),
      tone: action.tone,
    };
    if (!hasBuyRange) {
      amountRange = {
        kind: 'none',
        label: amountRange?.label || 'Suggested amount to invest now',
        minInr: 0,
        maxInr: 0,
        minShares: 0,
        maxShares: 0,
        note: priceZones.historyOnly
          ? 'No add amount is suggested because no add range is shown.'
          : 'No add amount is suggested because today’s price is outside the add range.',
      };
    } else if (amountRange?.kind === 'buy') {
      const sharePrice = buyGate.buy1Price || priceZones.buyRangeHigh;
      amountRange = {
        ...amountRange,
        sharePrice,
        ...sharesRange(amountRange.minInr, amountRange.maxInr, sharePrice),
        note: `${amountRange.note} This amount applies only inside the buy range, not at today’s higher price.`,
      };
    }
    nextSteps = nextSteps.map((step) => {
      const isBuyOrAdd = /buy|add/i.test(`${step.actionLabel || ''} ${step.triggerText || ''}`);
      if (!isBuyOrAdd) return step;
      const cappedTrigger = step.triggerPrice > priceZones.buyRangeHigh
        ? priceZones.buyRangeHigh
        : step.triggerPrice;
      return {
        ...step,
        actionLabel: String(step.actionLabel || '').replace(/\bnow\b/i, 'in the buy range'),
        timing: /today/i.test(step.timing || '') ? 'Only inside the buy range' : step.timing,
        triggerPrice: cappedTrigger,
        triggerText: cappedTrigger > 0 && cappedTrigger !== step.triggerPrice
          ? buyRangeTriggerText(priceZones)
          : step.triggerText,
      };
    });
  }
  if (priceZones.buyRangeHigh > 0) {
    nextSteps = nextSteps.map((step) => {
      const isBuyOrAdd = /buy|add/i.test(`${step.actionLabel || ''} ${step.triggerText || ''}`);
      if (!isBuyOrAdd || !(step.triggerPrice > priceZones.buyRangeHigh)) return step;
      return {
        ...step,
        triggerPrice: priceZones.buyRangeHigh,
        triggerText: buyRangeTriggerText(priceZones),
      };
    });
  }
  if (amountRange && (amountRange.minInr === 1 || amountRange.maxInr === 1)) {
    amountRange = {
      ...amountRange,
      minInr: amountRange.minInr === 1 ? 0 : amountRange.minInr,
      maxInr: amountRange.maxInr === 1 ? 0 : amountRange.maxInr,
    };
  }
  nextSteps = nextSteps.map((step) => {
    let minInr = step.amountMinInr === 1 ? 0 : step.amountMinInr;
    let maxInr = step.amountMaxInr === 1 ? 0 : step.amountMaxInr;
    const sharePrice = step.triggerPrice > 0 ? step.triggerPrice : currentPrice;
    const isBuyOrAdd = /buy|add/i.test(`${step.actionLabel || ''} ${step.triggerText || ''}`);
    if (isBuyOrAdd && sharePrice > 0 && maxInr > 0 && maxInr < sharePrice) {
      minInr = 0;
      maxInr = 0;
    } else if (isBuyOrAdd && sharePrice > 0 && minInr > 0 && minInr < sharePrice && maxInr >= sharePrice) {
      minInr = sharePrice;
    }
    return {
      ...step,
      amountMinInr: minInr,
      amountMaxInr: maxInr,
      ...(isBuyOrAdd ? sharesRange(minInr, maxInr, sharePrice) : {}),
    };
  });

  // 5. Before-you-act guardrails (Tax, Concentration, Market Mood, Change-my-mind triggers)
  const concentrationNote = owned
    ? (currentWeightPct > profile.maxSinglePct
      ? `Warning: ${symbol} is already ${currentWeightPct.toFixed(1)}% of your stock portfolio (above your ${profile.maxSinglePct}% comfort limit). Avoid adding more.`
      : ownedValue > targetValueMaxInr
        ? `Warning: ${symbol} is ${currentWeightPct.toFixed(1)}% of your stock portfolio today, above the ${targetMaxPct}% safe size for this rating. Avoid adding more.`
        : `Healthy size check: ${symbol} is ${currentWeightPct.toFixed(1)}% of your stock portfolio today (safe size for this rating: ${targetMinPct}%–${targetMaxPct}%; comfort limit: ${profile.maxSinglePct}%).`)
    : `Safe cap rule: Never put more than ${profile.maxSinglePct}% (${fmtPersonalInr(hardCapInr)}) of your stock portfolio into any single company.`;

  const vix = num(dailyBreadth?.vix);
  const taxNote = owned
    ? taxNoteForLots({
      lots: openLots,
      asOf: taxAsOf,
      instrument: taxInstrumentFromStock(sourceStock),
      salePrice: currentPrice,
      realizedLongTermGainInr,
      rates: EQUITY_DELIVERY,
    })
    : `Listed equity held ${EQUITY_DELIVERY.holdingMonthsLong} months or less is taxed at ${(EQUITY_DELIVERY.stcgRate * 100).toFixed(0)}% short-term. Longer holdings are taxed at ${(EQUITY_DELIVERY.ltcgRate * 100).toFixed(1)}% long-term above ₹${EQUITY_DELIVERY.ltcgExemptionInr.toLocaleString('en-IN')} a year across all holdings, plus ${(EQUITY_DELIVERY.cessRate * 100).toFixed(0)}% cess. Surcharge is not estimated without total income.`;

  const checklist = [];
  if (owned && currentWeightPct > profile.maxSinglePct) {
    checklist.push({
      triggered: true, kind: 'configured-cap',
      text: `Warning: ${symbol} is already ${currentWeightPct.toFixed(1)}% of your stock portfolio (above your ${profile.maxSinglePct}% comfort limit). Avoid adding more.`,
    });
  } else if (owned && ownedValue > targetValueMaxInr) {
    checklist.push({
      triggered: true, kind: 'rating-cap',
      text: `Warning: ${symbol} is ${currentWeightPct.toFixed(1)}% of your stock portfolio today, above the ${targetMaxPct}% safe size for this rating. Avoid adding more.`,
    });
  }
  if (raw.adv20Cr > 0 && raw.adv20Cr < 10) {
    checklist.push({
      triggered: true, kind: 'liquidity',
      text: `Smaller daily volume (~₹${raw.adv20Cr.toFixed(1)} crore/day): Always set a fixed maximum price (limit order) instead of a blind market order so you never overpay.`,
    });
  }
  if (vix != null && vix >= 22) {
    checklist.push({
      triggered: true, kind: 'market-risk',
      text: `Overall market mood is ${marketMood.label} (fear index at ${vix.toFixed(1)} — nervous). ${marketMood.shortNote}`,
    });
  }
  if (verdictCode === 'caution' && owned) {
    checklist.push({
      triggered: true, kind: 'rating-risk',
      text: `Follow Your Exact Next Steps to reduce ${symbol}. This is a sell plan for a weak rating, not a profit trim.`,
    });
  }

  const marketMoodNote = vix != null
    ? `Overall market mood is ${marketMood.label} (fear index at ${vix.toFixed(1)} — ${vix < 15 ? 'calm' : (vix < 22 ? 'watchful' : 'nervous')}). ${marketMood.shortNote}`
    : `Overall market mood is ${marketMood.label}. ${marketMood.shortNote}`;

  const liquidityNote = raw.adv20Cr >= 10
    ? `Easy to trade: Roughly ₹${Math.round(raw.adv20Cr).toLocaleString('en-IN')} crore trades daily, so your orders fill smoothly.`
    : (raw.adv20Cr > 0
      ? `Smaller daily volume (~₹${raw.adv20Cr.toFixed(1)} crore/day): Always set a fixed maximum price (limit order) instead of a blind market order so you never overpay.`
      : 'Always set a fixed maximum price (limit order) instead of a blind market order so you control your exact fill price.');

  const upgradeTriggers = [];
  if (raw.above200 && priceZones.avg200 > 0) {
    upgradeTriggers.push(
      `Price is above its 1-year average (${formatPricePlain(priceZones.avg200)}).`,
    );
  }
  if (raw.rsi >= 40 && raw.rsi <= 65) {
    upgradeTriggers.push(
      `Buying heat is in the healthy 40–65 zone (currently ${formatHeatPlain(raw.rsi)}/100).`,
    );
  }
  const revYoY = num(stock?.fundamentals?.revenue_yoy_pct);
  const debtToEq = num(stock?.fundamentals?.debt_to_equity);
  if (revYoY != null && revYoY >= 0 && (debtToEq == null || debtToEq <= 1.2)) {
    upgradeTriggers.push(
      `Latest yearly sales are up ${revYoY.toFixed(1)}%${debtToEq != null ? `, with debt at ${debtToEq.toFixed(2)}x owners' money` : ''}.`,
    );
  }
  if (!upgradeTriggers.length) {
    upgradeTriggers.push(
      raw.sma200 > 0
        ? `This plan gets stronger if price climbs back above its 1-year average (${formatPricePlain(priceZones.avg200)}) and buying heat returns to the 40–65 zone.`
        : 'This plan gets stronger if buying heat returns to the 40–65 zone.',
    );
  }

  const downgradeTriggers = [
    `Price falls to the review level (${formatPricePlain(priceZones.safetyFloorPrice)}). Recheck the company. This line is not an automatic sale.`,
    verdictCode === 'caution' && owned
      ? `Follow Your Exact Next Steps to reduce ${symbol}. This is a sell plan for a weak rating, not a profit trim.`
      : `Single-stock share grows above the ${targetMaxPct}% safe size for this rating — time to trim the extra shares.`,
    'Major negative company news (founders pledging their shares as loan collateral, sharp profit drop, or heavy new debt).',
  ];

  let ladderSellSteps = [];
  let ladderSellCapShares = 0;
  if (owned && (action.code === 'sell' || action.code === 'trim')) {
    ladderSellSteps = nextSteps.slice(0, 2);
    ladderSellCapShares = amountRange.maxShares;
  } else if (owned && action.code === 'hold') {
    ladderSellSteps = [nextSteps[2]];
    ladderSellCapShares = nextSteps[2]?.maxShares || 0;
  }

  const staggeredStrategy = buildStaggeredStrategy({
    symbol,
    owned,
    ownedShares,
    ownedValue,
    avgBuyPrice,
    currentPrice,
    priceZones,
    verdictCode,
    isOverheated,
    effectiveCashInr,
    targetValueMaxInr,
    targetMaxPct,
    marketMood,
    taxInfo,
    sellSteps: ladderSellSteps,
    sellCapShares: ladderSellCapShares,
    above200: raw.above200,
    hasOneYearAverage: raw.sma200 > 0,
  });

  const plan = {
    symbol,
    sector: stock.sector && stock.sector !== 'NSE/BSE' ? stock.sector : 'Indian Stocks',
    yearsRequested: history.years,
    historyLabel: history.label,
    dataSourceLabel: translateDataSource(stock.source, sourceStock),
    isSampleData: String(stock.source || '').toUpperCase() === 'DUCKDB_LAKE',
    asOfDate: stock.end_date ? String(stock.end_date).slice(0, 10) : '',
    verdict: {
      code: verdictCode,
      label: verdictMeta.label,
      score: overallScore,
      headline: verdictMeta.headline,
      summary: verdictMeta.summary,
    },
    overallRating,
    researchRating,
    verifiedCoverage: coverage,
    ratingBreakdown: overallScoreBreakdown(overallScore == null ? displayChecks : checks,
      ratingBusinessType, overallScore ?? provisionalScore, overallScore == null),
    action,
    position: {
      owned,
      shares: ownedShares,
      avgBuyPrice,
      currentPrice,
      currentValue: Math.round(ownedValue),
      investedValue: investedValue != null ? Math.round(investedValue) : null,
      profitLossInr,
      profitLossPct,
      currentWeightPct,
      targetWeightMinPct: targetMinPct,
      targetWeightMaxPct: targetMaxPct,
      targetValueMinInr,
      targetValueMaxInr,
      hardCapInr,
      portfolioBaseInr,
      cashAvailableInr: effectiveCashInr,
      riskLabel: profile.label,
      maxSinglePct: profile.maxSinglePct,
    },
    amountRange,
    priceZones,
    staggeredStrategy,
    nextSteps,
    waitForAverageAvailable,
    healthChecks: displayChecks,
    ratingSections: groupHealthChecksIntoSections(displayChecks, ratingBusinessType),
    businessType: ratingBusinessType,
    scoreWeights,
    guardrails: {
      taxNote,
      taxBadge: owned ? taxBadgeForLots(openLots, taxAsOf, EQUITY_DELIVERY) : taxBadgeForLots([], taxAsOf, EQUITY_DELIVERY),
      concentrationNote,
      marketMoodLabel: marketMood.label,
      marketMoodCode: regime?.regime ?? null,
      marketMoodTone: marketMood.tone,
      marketMoodNote,
      liquidityNote,
      upgradeTriggers,
      downgradeTriggers,
    },
    stockInput,
    actionAdviceBlocked: actionAdviceBlocked(stockInput),
    checklist,
    tradebookLots: openLots,
  };

  const hasRating = overallScore != null;
  const resolvedUserCap = userCap != null ? userCap : (profile.maxSinglePct / 100);
  const resolvedRatingCap = ratingCap != null
    ? ratingCap
    : (hasRating ? targetMaxPct / 100 : null);
  const decision = decidePosition({
    qty: stockInput.heldQty ?? ownedShares,
    sellableQty: stockInput.sellableQty ?? ownedShares,
    price: stockInput.snapshot ? stockInput.price : (stockInput.price ?? currentPrice),
    portfolioValue: stockInput.portfolioValue ?? totalPortfolioInr,
    ratingCap: resolvedRatingCap,
    userCap: resolvedUserCap,
    lotSize: stockInput.lotSize,
    blocked: actionAdviceBlocked(stockInput),
    profitBookingEnabled,
    advInr: num(stock?.adv20_inr),
  });
  const decided = suppressPurchaseStepsWithoutRanges(suppressAddsAboveHighTarget(applyDecisionToPlan(plan, decision)));
  if (decided?.decision?.state === 'OVER_CAP' && decided.priceZones) {
    decided.priceZones = {
      ...decided.priceZones,
      buyRangeLow: null,
      buyRangeHigh: null,
      hideAdd: true,
      zoneState: decided.priceZones.zoneState === 'ADD' ? 'HOLD' : decided.priceZones.zoneState,
    };
  }
  const blocked = blockPlanActionAdvice(decided, stockInput, ratingBlocked && decision.state !== 'OVER_CAP',
    missingPortfolio ? 'Portfolio value unavailable. Refresh holdings before sizing a position.' : '');
  return positionIsLoss(blocked?.position) ? rewriteLosingPositionCopy(blocked) : blocked;
}
