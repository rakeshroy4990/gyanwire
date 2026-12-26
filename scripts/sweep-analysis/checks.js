import { analystTargetAsOf, analystTargetView, planSharePrice } from '../../client/src/utils/deepAnalysisAnalyst.js';
import { getBusinessType } from '../../client/src/utils/deepAnalysisBusinessType.js';
import { matchPortfolioHolding, summarizePortfolioHoldings } from '../../client/src/utils/deepAnalysisHoldings.js';
import { buildDeepAnalysisPlan } from '../../client/src/utils/deepAnalysisPlan.js';
import { stockForecastView } from '../../client/src/utils/deepAnalysisStockForecast.js';
import { lotsForHolding } from '../../client/src/utils/deepAnalysisTax.js';

const NEVER_SHOW = {
  bank: ['order book', 'operating margin', 'debt/equity'],
  nbfc: ['order book', 'casa'],
  insurer: ['order book', 'debt/equity'],
  market_services: ['order book'],
  it_software: ['raw-material text'],
  order_driven: [],
  general: ['order book'],
  asset_heavy_services: ['order book'],
  fund_or_trust: ['all company ratios'],
  unknown: ['all company ratios'],
};

const COMPANY_CHECK_IDS = new Set([
  'recentGrowth',
  'profitability',
  'orderBook',
  'financialHealth',
  'valuation',
  'earningsQuality',
  'balanceSheet',
  'ownership',
]);

function num(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const parsed = Number(String(value).replace(/,/g, '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function text(value) {
  return String(value || '').trim();
}

function fail(check, detail) {
  return { check, detail };
}

function nearlyEqual(a, b) {
  if (a == null || b == null) return a == null && b == null;
  return Math.abs(a - b) < 0.02;
}

export function businessTypeFrom({ sector, industry, name, symbol } = {}) {
  return getBusinessType({ sector, industry, name, symbol });
}

function sellShareCounts(plan) {
  const counts = [];
  if (plan?.amountRange?.kind === 'sell') {
    counts.push({
      section: 'hero',
      minShares: num(plan.amountRange.minShares) ?? 0,
      maxShares: num(plan.amountRange.maxShares) ?? 0,
    });
  }
  const stepShares = (plan?.nextSteps || [])
    .filter((step) => /sell|trim|book|reduce/i.test(`${step?.actionLabel || ''} ${step?.triggerText || ''}`))
    .map((step) => num(step.maxShares) ?? 0);
  if (stepShares.length) {
    counts.push({
      section: 'nextSteps',
      minShares: stepShares.reduce((sum, n) => sum + n, 0),
      maxShares: stepShares.reduce((sum, n) => sum + n, 0),
    });
  }
  const ladderShares = (plan?.staggeredStrategy?.profitLadder?.tranches || [])
    .map((row) => num(row.shares) ?? 0);
  if (ladderShares.length) {
    counts.push({
      section: 'ladder',
      minShares: ladderShares.reduce((sum, n) => sum + n, 0),
      maxShares: ladderShares.reduce((sum, n) => sum + n, 0),
    });
  }
  return counts;
}

function buyTextPresent(plan, analystView) {
  const actionBlob = `${plan?.action?.code || ''} ${plan?.action?.badge || ''} ${plan?.action?.title || ''} ${plan?.action?.subtitle || ''}`;
  if (/\b(buy|add)\b/i.test(actionBlob) || plan?.action?.code === 'buy_wait_dip') return true;
  if ((plan?.nextSteps || []).some((step) => /\b(buy|add)\b/i.test(`${step?.actionLabel || ''} ${step?.reason || ''}`))) {
    return true;
  }
  if (String(analystView?.rank || '') === 'Buying') return true;
  const buySummary = plan?.staggeredStrategy?.buyLadder?.summary || '';
  if (/\bbuy\b/i.test(buySummary) && plan?.action?.code !== 'sell') return true;
  return false;
}

function overSizeCap(plan) {
  if (plan?.decision?.state === 'OVER_CAP') return true;
  if (plan?.decision?.state === 'AT_OR_BELOW_CAP' || plan?.decision?.state === 'BLOCKED') return false;
  const pos = plan?.position || {};
  const weight = num(pos.currentWeightPct);
  const decisionCap = num(plan?.decision?.cap);
  if (weight != null && decisionCap != null) return weight > decisionCap * 100;
  const maxSingle = num(pos.maxSinglePct);
  const value = num(pos.currentValue);
  const hardCap = num(pos.hardCapInr);
  const targetMax = num(pos.targetValueMaxInr);
  if (weight != null && maxSingle != null && weight > maxSingle) return true;
  if (value != null && hardCap != null && value > hardCap) return true;
  if (value != null && targetMax != null && value > targetMax) return true;
  return false;
}

function shownMetricText(check) {
  return `${check?.id || ''} ${check?.title || ''} ${check?.headlineValue || ''} ${check?.plainMeaning || ''} ${check?.exampleSentence || ''}`.toLowerCase();
}

function metricHitsNeverShow(type, check) {
  const banned = NEVER_SHOW[type] || NEVER_SHOW.unknown;
  const blob = shownMetricText(check);
  if (banned.includes('all company ratios') && COMPANY_CHECK_IDS.has(check?.id) && check?.hasData !== false && check?.score != null) {
    return `company ratio ${check.id} shown for ${type}`;
  }
  if (banned.includes('order book') && (check?.id === 'orderBook' || blob.includes('order book') || blob.includes('order-book'))) {
    if (check?.hasData !== false) return `order book shown for ${type}`;
  }
  if (banned.includes('operating margin') && (blob.includes('margin') || blob.includes('operating profit'))) {
    if (check?.id === 'profitability' && check?.hasData !== false) return `operating margin shown for ${type}`;
  }
  if (banned.includes('debt/equity') && (blob.includes('debt vs') || blob.includes('debt-to-equity') || check?.id === 'financialHealth')) {
    if (check?.id === 'financialHealth' && check?.hasData !== false && /debt/.test(blob)) {
      return `debt/equity shown for ${type}`;
    }
  }
  if (banned.includes('raw-material text') && /raw-material|raw material/.test(blob)) {
    return `raw-material text shown for ${type}`;
  }
  if (banned.includes('casa') && /\bcasa\b/.test(blob)) return `CASA shown for ${type}`;
  return null;
}

function hasPeriodOrDate(value) {
  return Boolean(text(value));
}

function calendarYears(start, end) {
  const from = Date.parse(String(start || ''));
  const to = Date.parse(String(end || ''));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return (to - from) / (365.25 * 24 * 60 * 60 * 1000);
}

function headlineHasNumber(value) {
  return /\d/.test(String(value || ''));
}

export function failedChecks({
  holding,
  matchBarPrice,
  plan,
  analystView,
  forecastView,
  stock,
  brief,
} = {}) {
  const failures = [];
  if (!plan) {
    failures.push(fail(0, 'plan missing'));
    return failures;
  }

  const sellCounts = sellShareCounts(plan);
  const uniqueMax = new Set(sellCounts.map((row) => row.maxShares));
  if (sellCounts.length >= 2 && uniqueMax.size > 1) {
    failures.push(fail(1, sellCounts.map((row) => `${row.section}=${row.maxShares}`).join('; ')));
  }

  const held = num(holding?.quantity) ?? num(plan?.position?.shares);
  const ladder = plan?.staggeredStrategy?.profitLadder;
  const sold = (ladder?.tranches || []).reduce((sum, row) => sum + (num(row.shares) ?? 0), 0);
  const kept = num(ladder?.coreShares);
  if (held != null && kept != null && sold + kept !== held) {
    failures.push(fail(2, `sold ${sold} + kept ${kept} != held ${held}`));
  } else if (held != null && plan?.amountRange?.kind === 'sell') {
    const heroSold = num(plan.amountRange.maxShares) ?? 0;
    const remain = held - heroSold;
    if (kept != null && remain !== kept) {
      failures.push(fail(2, `hero sold ${heroSold} leaves ${remain}, ladder kept ${kept}, held ${held}`));
    }
  }

  if (overSizeCap(plan) && buyTextPresent(plan, analystView)) {
    failures.push(fail(3, `buy text while weight ${plan.position?.currentWeightPct}% cap ${plan.position?.maxSinglePct}%`));
  }

  const prices = [
    ['holding', num(holding?.price)],
    ['matchBar', num(matchBarPrice)],
    ['plan.position', num(plan?.position?.currentPrice)],
    ['plan.zones', num(plan?.priceZones?.currentPrice)],
    ['analyst', num(analystView?.priceLabel)],
  ].filter(([, value]) => value != null && value > 0);
  if (!hasPeriodOrDate(stock?.end_date) && num(stock?.last_raw_close) != null) {
    prices.push(['history', num(stock.last_raw_close)]);
  }
  const firstPrice = prices[0]?.[1];
  const mismatch = prices.filter(([, value]) => !nearlyEqual(value, firstPrice));
  if (mismatch.length) {
    failures.push(fail(4, prices.map(([name, value]) => `${name}=${value}`).join('; ')));
  }

  const low = num(plan?.priceZones?.buyRangeLow);
  const high = num(plan?.priceZones?.buyRangeHigh);
  if (low != null && high != null && low > high) {
    failures.push(fail(5, `buy range reversed ${low} > ${high}`));
  } else if ((low == null) !== (high == null)) {
    failures.push(fail(5, `buy range incomplete low=${low} high=${high}`));
  }

  const currentPrice = num(plan?.position?.currentPrice) ?? num(holding?.price);
  const waitBits = [
    plan?.action?.badge,
    plan?.action?.title,
    plan?.action?.subtitle,
    ...(plan?.nextSteps || []).flatMap((step) => [step?.actionLabel, step?.triggerText, step?.timing]),
  ];
  for (const bit of waitBits) {
    const label = String(bit || '');
    if (!/wait/i.test(label)) continue;
    const rupeeMatches = [...label.matchAll(/₹\s*([0-9][0-9,]*(?:\.[0-9]+)?)/g)];
    const waitPrice = rupeeMatches.length
      ? num(rupeeMatches[rupeeMatches.length - 1][1])
      : num((plan?.nextSteps || []).find((step) => step?.triggerText === bit || step?.actionLabel === bit)?.triggerPrice);
    if (waitPrice != null && currentPrice != null && currentPrice >= waitPrice) {
      failures.push(fail(6, `${label} while price ${currentPrice} >= ${waitPrice}`));
      break;
    }
  }
  for (const step of plan?.nextSteps || []) {
    const label = `${step?.actionLabel || ''} ${step?.timing || ''} ${step?.triggerText || ''}`;
    if (!/wait/i.test(label)) continue;
    const waitPrice = num(step?.triggerPrice);
    if (waitPrice != null && waitPrice > 0 && currentPrice != null && currentPrice >= waitPrice) {
      failures.push(fail(6, `${step.actionLabel} waits for ${waitPrice} while price is ${currentPrice}`));
      break;
    }
  }

  const type = businessTypeFrom({
    sector: stock?.fundamentals?.sector || stock?.sector || brief?.sector,
    industry: stock?.fundamentals?.industry,
    name: stock?.fundamentals?.company_name || brief?.name,
    symbol: stock?.symbol || holding?.symbol,
  });
  for (const check of plan?.healthChecks || []) {
    const hit = metricHitsNeverShow(type, check);
    if (hit) failures.push(fail(7, hit));
  }

  const fundamentals = stock?.fundamentals || {};
  const filingDate = fundamentals.as_of_date || fundamentals.asOf || fundamentals.period;
  for (const check of plan?.healthChecks || []) {
    if (!headlineHasNumber(check?.headlineValue) || check?.hasData === false) continue;
    const companyMetric = COMPANY_CHECK_IDS.has(check.id);
    if (companyMetric && !hasPeriodOrDate(filingDate) && !hasPeriodOrDate(check.period) && !hasPeriodOrDate(check.asOf)) {
      failures.push(fail(8, `${check.id} headline "${check.headlineValue}" has no period or date`));
    }
    if (!companyMetric && !hasPeriodOrDate(plan.asOfDate) && !hasPeriodOrDate(stock?.end_date) && !hasPeriodOrDate(check.period)) {
      failures.push(fail(8, `${check.id} headline "${check.headlineValue}" has no period or date`));
    }
  }
  const analystDate = analystView?.asOf || forecastView?.asOf || analystTargetAsOf(brief) || brief?.asOf || brief?.as_of || brief?.date;
  if ((analystView?.figures || []).length && !hasPeriodOrDate(analystDate)) {
    failures.push(fail(8, 'analyst targets have no period or date'));
  }
  if (forecastView?.status === 'ready' && !hasPeriodOrDate(analystDate)) {
    failures.push(fail(8, 'forecast uses analyst targets with no date'));
  }

  for (const check of plan?.healthChecks || []) {
    if (check?.score == null) continue;
    if (check.hasData === false) {
      failures.push(fail(9, `${check.id} scored ${check.score} with hasData false`));
      continue;
    }
    if (check.id === 'trend' && check.hasData !== true && /unavailable|not enough/i.test(`${check.headlineValue || ''} ${check.statusLabel || ''}`)) {
      failures.push(fail(9, 'trend scored while averages are missing'));
    }
    if (check.id === 'financialHealth' && fundamentals.debt_to_equity == null && check.hasData !== false) {
      failures.push(fail(9, 'financial health scored while debt/equity is missing'));
    }
    if (check.id === 'profitability' && (fundamentals.roe_pct == null || fundamentals.opm_pct == null) && check.score != null) {
      failures.push(fail(9, 'profitability scored from a missing ROE or margin input'));
    }
    if (check.id === 'orderBook' && check.hasData !== false) {
      failures.push(fail(9, 'order book scored without a published order-book input'));
    }
  }
  if (stock?.cagrPct === 0 && !(num(stock?.first_tr_close) > 0 && num(stock?.last_tr_close) > 0) && (plan.healthChecks || []).some((c) => c.id === 'growth' && c.score != null)) {
    failures.push(fail(9, 'growth scored from a missing price history input'));
  }

  const yearsRequested = num(stock?.yearsRequested) ?? num(plan?.yearsRequested);
  const tradingDays = num(stock?.trading_days);
  const historyYears = tradingDays != null ? tradingDays / 252 : null;
  if (yearsRequested != null && historyYears != null && historyYears > yearsRequested + 0.15 && stock?.cagrPct != null) {
    failures.push(fail(10, `CAGR window ${historyYears.toFixed(1)}y longer than requested ${yearsRequested}y`));
  }
  const listedYears = calendarYears(stock?.start_date, stock?.end_date);
  const growthCheck = (plan.healthChecks || []).find((check) => check.id === 'growth');
  if (yearsRequested != null && listedYears != null && listedYears * 365.25 < yearsRequested * 365
      && growthCheck && /\d/.test(String(growthCheck.headlineValue || '')) && !/not available/i.test(String(growthCheck.headlineValue || ''))) {
    failures.push(fail(10, `${yearsRequested}-year return shown with only ${listedYears.toFixed(1)}y of price history`));
  }
  const availableYears = num(plan?.yearsRequested) ?? listedYears ?? historyYears;
  const shownHistoryText = [
    plan?.historyLabel,
    ...(plan?.healthChecks || []).flatMap((check) => [check?.headlineValue, check?.plainMeaning, check?.exampleSentence, check?.title]),
    ...(plan?.nextSteps || []).flatMap((step) => [step?.actionLabel, step?.reason, step?.purpose, step?.cancelIf]),
  ].join(' ');
  if (availableYears != null && availableYears < 1 && stock?.cagrPct != null && /per year|a year|normal year/i.test(shownHistoryText)) {
    failures.push(fail(10, `annual return shown with only ${availableYears}y of price history`));
  }
  if (availableYears != null && availableYears < 1 && /1-year|1 year/i.test(shownHistoryText)) {
    failures.push(fail(10, `1-year return or average shown with only ${availableYears}y of price history`));
  }
  if (tradingDays != null && tradingDays < 200 && num(stock?.sma200) != null) {
    failures.push(fail(10, `1-year average present with only ${tradingDays} sessions`));
  }
  if (tradingDays != null && tradingDays < 252 && num(stock?.sma252) != null) {
    failures.push(fail(10, `sma252 present with only ${tradingDays} sessions`));
  }
  if (yearsRequested != null && yearsRequested < 15 && num(stock?.sma200) != null && tradingDays != null && tradingDays > yearsRequested * 252 + 20) {
    failures.push(fail(10, `averages use ${tradingDays} sessions while return window requested ${yearsRequested}y`));
  }

  if (plan?.position?.owned) {
    const lots = Array.isArray(plan.tradebookLots) ? plan.tradebookLots : [];
    if (!lots.length && !/Holding period unknown/.test(String(plan.guardrails?.taxNote || ''))) {
      failures.push(fail(11, 'missing lots without Holding period unknown'));
    }
    const price = num(plan.position.currentPrice);
    const average = num(plan.position.avgBuyPrice);
    if (price != null && average != null && price < average) {
      const blob = JSON.stringify(plan);
      if (/book profit|profit booking|profit-booking|Book up/i.test(blob)) {
        failures.push(fail(11, 'losing position still uses book-profit wording'));
      }
    }
    if (!Array.isArray(plan.checklist) || plan.checklist.some((item) => !item?.triggered)) {
      failures.push(fail(11, 'checklist includes a check that is not triggered'));
    }
  }

  return failures;
}

export function runHoldingSweep({
  holding,
  holdings = null,
  portfolioTotal,
  cashAvailable = null,
  stock,
  brief = null,
  scoreRow = null,
  regime = null,
  taxLot = null,
  kiteResults = null,
  dailyBreadth = null,
  riskStyle = 'balanced',
} = {}) {
  const book = holdings || (holding ? [holding] : []);
  const summary = summarizePortfolioHoldings(book);
  const matched = holding
    ? matchPortfolioHolding(summary, holding.symbol) || holding
    : null;
  const plan = buildDeepAnalysisPlan({
    stock,
    holding: matched,
    totalPortfolioInr: portfolioTotal ?? summary.totalValue,
    cashAvailableInr: cashAvailable,
    riskStyle,
    scoreRow,
    regime,
    taxLot,
    kiteResults,
    tradebookLots: lotsForHolding({
      symbol: matched?.symbol || holding?.symbol,
      holdingQuantity: matched?.quantity ?? holding?.quantity,
      kiteResults,
      tradebookLots: taxLot?.acquiredOn ? [taxLot] : (Array.isArray(taxLot?.lots) ? taxLot.lots : null),
      asOf: stock?.end_date ? String(stock.end_date).slice(0, 10) : null,
    }),
    dailyBreadth,
    allowSellBelowAverage: false,
    analystBrief: brief,
  });
  const price = planSharePrice(plan, matched?.symbol || stock?.symbol);
  const analystView = analystTargetView({
    symbol: matched?.symbol || stock?.symbol,
    brief,
    price,
    loading: false,
    error: '',
    overCap: plan?.decision?.state === 'OVER_CAP',
    asOf: new Date().toISOString().slice(0, 10),
  });
  const forecastView = stockForecastView({
    symbol: matched?.symbol || stock?.symbol,
    brief,
    price,
    plan,
    rsi: stock?.rsi14,
    loading: false,
    error: '',
    asOf: new Date().toISOString().slice(0, 10),
  });
  const failures = failedChecks({
    holding: matched,
    matchBarPrice: matched?.price,
    plan,
    analystView,
    forecastView,
    stock,
    brief,
  });
  return { plan, analystView, forecastView, matched, failures };
}
