import { evaluateAnalystTargets } from './deepAnalysisZones.js';
/**
 * Dated Deep Analysis input. Missing numbers stay null. Action advice is blocked
 * when price or a holding quantity is missing.
 */

import { SCORECARD_METRICS } from './deepAnalysisBusinessType.js';

const COMPANY_STALE_DAYS = 200;

const COMPANY_METRIC_KEYS = [
  'revenue_yoy_pct',
  'ttm_revenue_cr',
  'roe_pct',
  'opm_pct',
  'debt_to_equity',
  'promoter_holding_pct',
  'dividend_yield_pct',
  'pe',
  'pb',
  'interest_coverage',
  'working_capital_days',
  'promoter_pledge_pct',
];

const PRICE_METRIC_KEYS = [
  ['cagrPct', 'cagrPct'],
  ['annualizedVolPct', 'annualizedVolPct'],
  ['maxDrawdownPct', 'maxDrawdownPct'],
  ['rsi14', 'rsi14'],
];

function toNumber(value) {
  if (value == null || value === '') return null;
  const amount = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : null;
}

function positiveNumber(value) {
  const amount = toNumber(value);
  return amount != null && amount > 0 ? amount : null;
}

function isoDate(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function daysBetween(earlier, later) {
  const start = isoDate(earlier);
  const end = isoDate(later);
  if (!start || !end) return null;
  const startMs = Date.parse(`${start}T00:00:00Z`);
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  return Math.round((endMs - startMs) / 86400000);
}

function metricStatus({ value, asOf, asOfToday, staleAfterDays }) {
  if (value == null) return 'missing';
  if (!asOf) return 'missing';
  const age = daysBetween(asOf, asOfToday);
  if (age != null && staleAfterDays != null && age > staleAfterDays) return 'stale';
  return 'ok';
}

export function companyMetric(key, fundamentals, asOfToday, requirePublication = false) {
  const raw = fundamentals ? fundamentals[key] : null;
  const value = toNumber(raw);
  const fieldEvidence = fundamentals?.metricEvidence;
  const field = fieldEvidence?.[key];
  const period = isoDate(fieldEvidence ? field?.period : fundamentals?.as_of_date);
  const publishedAt = fieldEvidence ? field?.publishedAt : (fundamentals?.published_at ?? fundamentals?.publishedAt);
  const published = isoDate(publishedAt);
  const asOf = published || (requirePublication ? null : period);
  const future = asOf && (
    daysBetween(asOf, asOfToday) < 0
    || (String(asOfToday || '').includes('T') && Date.parse(publishedAt) > Date.parse(asOfToday))
  );
  const source = (fieldEvidence ? field?.source : fundamentals?.source) || null;
  return {
    value,
    period,
    asOf,
    source,
    status: future ? 'future' : metricStatus({
      value,
      asOf,
      asOfToday,
      staleAfterDays: COMPANY_STALE_DAYS,
    }),
  };
}

export function adjustedClose(row) {
  return positiveNumber(row?.split_adj_close)
    ?? positiveNumber(row?.close)
    ?? positiveNumber(row?.raw_close);
}

function rawClose(row) {
  return positiveNumber(row?.raw_close) ?? positiveNumber(row?.rawClose);
}

function samePrice(left, right) {
  return left != null && right != null && Math.abs(left - right) < 0.01;
}

function latestBarIsCurrentScale(series) {
  if (!Array.isArray(series) || !series.length) return false;
  const raw = rawClose(series[0]);
  const adj = adjustedClose(series[0]);
  return raw != null && adj != null && samePrice(raw, adj);
}

export function splitFactor(series) {
  if (!Array.isArray(series) || !latestBarIsCurrentScale(series)) return null;
  let factor = null;
  for (const row of series) {
    const raw = rawClose(row);
    const adj = adjustedClose(row);
    if (raw == null || adj == null || !(adj > 0)) continue;
    const ratio = raw / adj;
    if (!(ratio > 0) || samePrice(raw, adj)) continue;
    if (factor == null || Math.abs(ratio - 1) > Math.abs(factor - 1)) factor = ratio;
  }
  return factor;
}

function averageMatchesOldRawClose(average, series) {
  if (!Array.isArray(series)) return false;
  return series.some((row) => {
    const raw = rawClose(row);
    const adj = adjustedClose(row);
    return raw != null && adj != null && !samePrice(raw, adj) && samePrice(average, raw);
  });
}

function adjustedRange(series) {
  const closes = (Array.isArray(series) ? series : [])
    .map((row) => adjustedClose(row))
    .filter((value) => value != null);
  if (!closes.length) return null;
  return { low: Math.min(...closes), high: Math.max(...closes) };
}

export function adjustAveragePrice(avgPrice, price, series) {
  const average = positiveNumber(avgPrice);
  if (average == null) return null;
  const factor = splitFactor(series);
  if (factor == null || !averageMatchesOldRawClose(average, series)) return average;
  return average / factor;
}

function priceHistoryFrom(series) {
  if (!Array.isArray(series)) return [];
  return series.map((row) => {
    const close = adjustedClose(row);
    const raw = rawClose(row);
    const scale = raw != null && close != null && raw > 0 ? close / raw : 1;
    const high = positiveNumber(row?.raw_high ?? row?.high);
    const low = positiveNumber(row?.raw_low ?? row?.low);
    return {
      date: isoDate(row?.trade_date ?? row?.date),
      close,
      high: high == null ? null : high * scale,
      low: low == null ? null : low * scale,
    };
  }).filter((row) => row.close != null);
}

function latestHistoryDate(series, stock) {
  const fromStock = isoDate(stock?.end_date);
  if (fromStock) return fromStock;
  if (!Array.isArray(series) || !series.length) return null;
  return isoDate(series[0]?.trade_date ?? series[0]?.date);
}

function resolvePrice({ holding, stock, history }) {
  const broker = positiveNumber(holding?.price ?? holding?.last ?? holding?.lastPrice);
  if (broker != null) return broker;
  if (history.length && history[0].close != null) return history[0].close;
  return positiveNumber(stock?.last_split_adj_close)
    ?? positiveNumber(stock?.last_raw_close);
}

/** The same quote validity rule powers the stock header and the execution-price model. */
export function currentWebQuote(stock, fallbackExchange = null) {
  const quote = stock?.currentQuote;
  const completed = isoDate(stock?.marketSession?.latestCompletedSession);
  const quoteSession = isoDate(quote?.session);
  const quotePrice = positiveNumber(quote?.price);
  const expectedExchange = stock?.exchange || fallbackExchange || 'NSE';
  return quote?.status === 'ok' && quotePrice != null && quoteSession
    && quote.exchange === expectedExchange && quote.currency === 'INR'
    && (!completed || quoteSession >= completed)
    && Number.isFinite(Date.parse(quote.tradedAt))
    && Number.isFinite(Date.parse(quote.retrievedAt))
    && Date.parse(quote.tradedAt) <= Date.parse(quote.retrievedAt)
    ? { ...quote, price: quotePrice, session: quoteSession } : null;
}

function marketSnapshot({ holding, stock, history, priceAsOf, brief, context }) {
  if (!stock?.marketSession) return null;
  const completed = isoDate(stock.marketSession.latestCompletedSession);
  const brokerQuote = positiveNumber(holding?.price);
  const brokerSession = isoDate(holding?.quoteSession);
  const lastRawClose = positiveNumber(stock.last_raw_close);
  const quote = currentWebQuote(stock, context?.exchange);
  const quoteSession = isoDate(stock.currentQuote?.session);
  const executionPrice = quote
    ? { value: quote.price, session: quote.session, source: 'web', status: 'ok', provider: quote.source,
        tradedAt: quote.tradedAt, retrievedAt: quote.retrievedAt, exchange: quote.exchange }
    : { value: null, session: null, source: null, status: stock.currentQuote?.status === 'stale' || (quoteSession && completed && quoteSession < completed) ? 'stale' : 'missing' };
  return {
    account: context?.account ?? null,
    instrument: { symbol: stock.symbol ?? null, exchange: context?.exchange ?? null, isin: context?.isin ?? null },
    policy: 'web-quote-v2',
    revision: stock.provenance?.datasetRevision ?? null,
    asOf: stock.marketSession.asOf ?? null,
    latestCompletedSession: completed,
    brokerQuote: { value: brokerQuote, session: brokerSession },
    executionPrice,
    historicalClose: { value: history[0]?.close ?? lastRawClose, session: priceAsOf },
    holdingsAsOf: context?.holdingsAsOf ?? null,
    cashAsOf: context?.cashAsOf ?? null,
    filingPublishedAt: stock.fundamentals?.published_at ?? stock.fundamentals?.publishedAt ?? null,
    targetAsOf: brief?.asOf ?? brief?.date ?? null,
    adjustmentUnresolved: Boolean(holding && stock.recentSeries?.some(row => {
      const raw = rawClose(row);
      const adjusted = adjustedClose(row);
      return raw != null && adjusted != null && !samePrice(raw, adjusted);
    }) && holding.adjustmentStatus !== 'reconciled'),
  };
}

export function priceToFiledBook(stock, input) {
  if (!['bank', 'nbfc'].includes(input.businessType)) return null;
  const book = input.metrics.book_value_per_share;
  const execution = input.snapshot?.executionPrice;
  if (book?.status !== 'ok' || !book.period || !(book.value > 0) || execution?.status !== 'ok'
      || !book.asOf || book.asOf > execution.session || book.period > book.asOf) return null;

  // A per-share filing cannot be paired with a post-split price on a different share basis.
  const basisChanged = (stock.recentSeries || []).some((row) => {
    const session = isoDate(row.trade_date ?? row.date);
    if (!session || session < book.period || session > execution.session) return false;
    const raw = rawClose(row);
    const adjusted = positiveNumber(row.split_adj_close);
    return raw != null && adjusted != null && !samePrice(raw, adjusted);
  });
  return basisChanged ? null : { pb: execution.value / book.value, pb_price_session: execution.session };
}

function buildTargets(brief, asOfToday) {
  if (!brief || typeof brief !== 'object') return null;
  const result = evaluateAnalystTargets({ brief, asOf: asOfToday });
  return {
    mean: result.mean,
    median: result.median,
    low: result.low,
    high: result.high,
    asOf: result.asOf,
    source: brief.source || null,
    status: result.eligible ? 'ok' : result.reason,
  };
}

function holdingBuckets(holding) {
  if (!holding) {
    return { quantityMissing: false, heldQty: null, sellableQty: null };
  }
  const mapped = (holding.settledQty != null || holding.t1Qty != null || holding.pledgedQty != null
    || holding.mtfQty != null || holding.quantity != null || holding.t1_quantity != null
    || holding.collateral_quantity != null || holding.mtf)
    ? kiteSellableQuantity({
      quantity: holding.settledQty ?? holding.quantity,
      t1_quantity: holding.t1Qty ?? holding.t1_quantity,
      collateral_quantity: holding.pledgedQty ?? holding.collateral_quantity,
      mtfQty: holding.mtfQty,
      mtf: holding.mtf,
    })
    : null;

  if (holding.sellableQty != null || holding.sellableQty === 0) {
    const held = toNumber(holding.quantity) ?? mapped?.heldQty ?? null;
    return {
      quantityMissing: held == null,
      heldQty: held,
      sellableQty: toNumber(holding.sellableQty),
    };
  }

  const held = toNumber(holding.quantity ?? holding.qty);
  if (held == null && (holding.settledQty == null && holding.t1Qty == null)) {
    return { quantityMissing: true, heldQty: null, sellableQty: null };
  }
  if (holding.settledQty != null || holding.t1Qty != null || holding.pledgedQty != null) {
    return {
      quantityMissing: false,
      heldQty: held,
      sellableQty: toNumber(holding.settledQty) ?? 0,
    };
  }
  if (mapped && (holding.t1_quantity != null || holding.collateral_quantity != null)) {
    return {
      quantityMissing: held == null && mapped.heldQty == null,
      heldQty: held ?? mapped.heldQty,
      sellableQty: mapped.sellableQty,
    };
  }
  return {
    quantityMissing: held == null,
    heldQty: held,
    sellableQty: held,
  };
}

/**
 * Kite holdings: `quantity` is settled (T+2), `t1_quantity` is not yet delivered,
 * `collateral_quantity` is pledged. Only settled shares are sellable.
 */
export function kiteSellableQuantity(item = {}) {
  const settledPresent = item.quantity != null && item.quantity !== '';
  const t1Present = item.t1_quantity != null && item.t1_quantity !== '';
  const pledgedPresent = item.collateral_quantity != null && item.collateral_quantity !== '';
  const mtfRaw = item.mtf && typeof item.mtf === 'object' ? item.mtf.quantity : item.mtfQty;
  const mtfPresent = mtfRaw != null && mtfRaw !== '';
  if (!settledPresent && !t1Present && !pledgedPresent && !mtfPresent) {
    return {
      settledQty: null,
      t1Qty: null,
      pledgedQty: null,
      mtfQty: null,
      heldQty: null,
      sellableQty: null,
    };
  }
  const settledQty = toNumber(item.quantity) ?? 0;
  const t1Qty = toNumber(item.t1_quantity) ?? 0;
  const pledgedQty = toNumber(item.collateral_quantity) ?? 0;
  const mtfQty = toNumber(mtfRaw) ?? 0;
  return {
    settledQty,
    t1Qty,
    pledgedQty,
    mtfQty,
    heldQty: settledQty + t1Qty + pledgedQty + mtfQty,
    sellableQty: settledQty,
  };
}

function applicableMetricKeys(businessType) {
  const rows = SCORECARD_METRICS[businessType];
  if (!rows) return null;
  const keys = new Set();
  for (const [, , aliases] of rows) {
    for (const key of aliases) keys.add(key);
  }
  if (businessType === 'bank') keys.add('nii_yoy_pct');
  if (businessType === 'bank' || businessType === 'nbfc') {
    keys.add('pb');
    keys.add('book_value_per_share');
    keys.add('roe_pct');
  } else if (businessType === 'insurer') {
    keys.add('pev');
    keys.add('p_ev');
    keys.add('price_to_ev');
  } else if (businessType !== 'unknown' && businessType !== 'fund_or_trust') {
    keys.add('pe');
    keys.add('pb');
  }
  return keys;
}

export function buildStockInput({
  symbol = null,
  businessType = null,
  holding = null,
  stock = null,
  portfolioValue = null,
  ratingCap = null,
  userCap = null,
  brief = null,
  asOf = null,
  lotSize = null,
  context = null,
} = {}) {
  const series = Array.isArray(stock?.recentSeries) ? stock.recentSeries : [];
  const history = priceHistoryFrom(series);
  const priceAsOf = latestHistoryDate(series, stock);
  const snapshot = marketSnapshot({ holding, stock, history, priceAsOf, brief, context });
  const price = snapshot ? snapshot.executionPrice.value : resolvePrice({ holding, stock, history });
  const buckets = holdingBuckets(holding);
  const avgRaw = holding ? (holding.averagePrice ?? holding.average ?? holding.average_price) : null;
  const avgPrice = holding ? (snapshot ? positiveNumber(avgRaw) : adjustAveragePrice(avgRaw, price, series)) : null;
  const fundamentals = stock?.fundamentals && typeof stock.fundamentals === 'object'
    ? stock.fundamentals
    : null;
  const metrics = {};
  for (const key of COMPANY_METRIC_KEYS) {
    metrics[key] = companyMetric(key, fundamentals, asOf ?? snapshot?.asOf, Boolean(snapshot));
  }
  if (fundamentals) {
    for (const [key, raw] of Object.entries(fundamentals)) {
      if (metrics[key] || key === 'as_of_date' || key === 'source') continue;
      if (toNumber(raw) == null) continue;
      metrics[key] = companyMetric(key, fundamentals, asOf ?? snapshot?.asOf, Boolean(snapshot));
    }
  }
  const applicable = applicableMetricKeys(businessType);
  if (applicable) {
    for (const [key, metric] of Object.entries(metrics)) {
      if (!applicable.has(key)) {
        metrics[key] = { ...metric, evidenceStatus: metric.status, status: 'not_applicable' };
      }
    }
  }
  for (const [key] of PRICE_METRIC_KEYS) {
    const value = toNumber(stock?.[key]);
    metrics[key] = {
      value,
      period: priceAsOf,
      asOf: priceAsOf,
      source: stock?.source == null || stock.source === '' ? null : String(stock.source),
      status: value == null ? 'missing' : (priceAsOf ? 'ok' : 'missing'),
    };
  }

  return {
    symbol: symbol || stock?.symbol || holding?.symbol || null,
    businessType: businessType ?? null,
    sellableQty: buckets.sellableQty,
    avgPrice,
    price,
    priceAsOf: snapshot ? snapshot.executionPrice.session : priceAsOf,
    snapshot,
    lotSize: toNumber(lotSize ?? holding?.lotSize ?? stock?.lotSize),
    portfolioValue: toNumber(portfolioValue),
    ratingCap: toNumber(ratingCap),
    userCap: toNumber(userCap),
    priceHistory: history,
    targets: buildTargets(brief, asOf),
    metrics,
    quantityMissing: buckets.quantityMissing,
    heldQty: buckets.heldQty,
  };
}

export function actionAdviceBlocked(input) {
  if (!input) return true;
  if (input.snapshot?.adjustmentUnresolved) return true;
  if (input.price == null) return true;
  if (input.quantityMissing) return true;
  return false;
}

function trailingMean(closes, window) {
  if (closes.length < window) return null;
  const slice = closes.slice(0, window);
  return slice.reduce((sum, value) => sum + value, 0) / slice.length;
}

/** Copy a stock payload so Deep Analysis reads split-adjusted closes. */
export function stockWithAdjustedPrices(stock) {
  if (!stock || typeof stock !== 'object') return stock;
  const series = Array.isArray(stock.recentSeries) ? stock.recentSeries : null;
  if (!series) return stock;
  const adjustedSeries = series.map((row) => {
    const close = adjustedClose(row);
    const raw = rawClose(row);
    const scale = raw != null && close != null && raw > 0 ? close / raw : 1;
    const high = positiveNumber(row?.raw_high ?? row?.high);
    const low = positiveNumber(row?.raw_low ?? row?.low);
    return {
      ...row,
      raw_close: close ?? row.raw_close,
      split_adj_close: close ?? row.split_adj_close,
      raw_high: high == null ? row.raw_high : high * scale,
      raw_low: low == null ? row.raw_low : low * scale,
    };
  });
  const closes = adjustedSeries.map((row) => adjustedClose(row)).filter((value) => value != null);
  const factor = splitFactor(series);
  const next = {
    ...stock,
    recentSeries: adjustedSeries,
  };
  const latestRaw = series.length ? rawClose(series[0]) : null;
  const latestAdj = closes.length ? closes[0] : null;
  if (latestAdj != null && (stock.last_raw_close == null || stock.last_raw_close === '' || Number(stock.last_raw_close) === 0)) {
    next.last_raw_close = latestAdj;
  } else if (latestAdj != null && latestRaw != null && latestRaw !== latestAdj) {
    next.last_raw_close = latestAdj;
  }
  if (factor != null) {
    const sma50 = trailingMean(closes, 50);
    const sma200 = trailingMean(closes, 200);
    const sma252 = trailingMean(closes, 252);
    if (sma50 != null) next.sma50 = sma50;
    if (sma200 != null) next.sma200 = sma200;
    if (sma252 != null) next.sma252 = sma252;
  }
  return next;
}

export function holdingWithAdjustedAverage(holding, stock) {
  if (!holding) return holding;
  const series = Array.isArray(stock?.recentSeries) ? stock.recentSeries : [];
  const price = positiveNumber(holding.price) ?? adjustedClose(series[0]) ?? positiveNumber(stock?.last_raw_close);
  const avgPrice = adjustAveragePrice(holding.averagePrice ?? holding.average, price, series);
  if (avgPrice == null || avgPrice === holding.averagePrice) return holding;
  return { ...holding, averagePrice: avgPrice };
}

export function blockPlanActionAdvice(plan, input, ratingBlocked = false, sizingBlock = '') {
  const inputBlocked = actionAdviceBlocked(input);
  if (!plan || (!inputBlocked && !ratingBlocked && !sizingBlock)) {
    return plan ? { ...plan, stockInput: input, actionAdviceBlocked: false } : plan;
  }
  const missingPrice = input?.price == null;
  const reason = sizingBlock || (input?.snapshot?.adjustmentUnresolved
    ? 'Corporate-action adjustments are unresolved. Verify the broker quantity and cost before sizing.'
    : input?.snapshot?.executionPrice?.status === 'stale'
    ? 'The web quote is out of date. Price-based advice is paused.'
    : missingPrice
    ? 'A current web quote is not available, so no action advice is shown.'
    : inputBlocked
    ? 'Share quantity is not available, so no action advice is shown.'
    : plan.overallRating?.provisional
    ? 'A provisional current rating is available, but too few publication-verified checks support trade sizing.'
    : plan.businessType === 'unknown' && ratingBlocked
    ? 'Full trade sizing requires a verified business type and company-specific checks.'
    : plan.researchRating
    ? `Research rating is available. Full trade sizing needs ${Math.ceil(plan.overallRating.coverageApplicable * 0.6)} of ${plan.overallRating.coverageApplicable} company and market checks; ${plan.overallRating.coverageUsed} are currently scored.`
    : 'Too few checks could be scored to suggest a trade or holding size.');
  return {
    ...plan,
    stockInput: input,
    actionAdviceBlocked: true,
    ratingAdviceBlocked: ratingBlocked && !inputBlocked,
    decision: {
      ...(plan.decision || {}),
      state: 'BLOCKED',
      trimShares: 0,
      profitShares: 0,
      profitTranches: [],
    },
    verdict: {
      ...(plan.verdict || {}),
      headline: 'Action advice is paused',
      summary: reason,
    },
    action: {
      code: 'blocked',
      badge: 'Advice paused',
      title: 'Action advice is paused',
      subtitle: reason,
      tone: 'mixed',
    },
    amountRange: {
      kind: 'blocked',
      label: 'Advice paused',
      minInr: null,
      maxInr: null,
      minShares: null,
      maxShares: null,
      sharePrice: null,
      note: reason,
    },
    nextSteps: [],
    staggeredStrategy: {
      defaultTab: 'profit',
      profitLadder: {
        title: 'Profit booking',
        tabLabel: 'Profit booking',
        summary: reason,
        tranches: [],
        showCore: false,
        coreHoldPct: null,
        coreShares: 0,
        coreEstInr: null,
        trailPrice: null,
        taxNudge: '',
        coreWhy: '',
      },
      buyLadder: {
        summary: reason,
        deployBudgetInr: null,
        tranches: [],
      },
    },
    position: {
      ...(plan.position || {}),
      shares: input?.heldQty ?? plan.position?.shares ?? null,
      owned: (input?.heldQty ?? plan.position?.shares ?? 0) > 0,
      currentPrice: input?.price ?? null,
      ...(missingPrice ? { currentValue: null, profitLossInr: null, profitLossPct: null, currentWeightPct: null } : {}),
      avgBuyPrice: input?.avgPrice ?? plan.position?.avgBuyPrice ?? null,
    },
    priceZones: {
      ...(plan.priceZones || {}),
      currentPrice: input?.price ?? null,
      buyRangeLow: null,
      buyRangeHigh: null,
      strongBuyLow: null,
      strongBuyHigh: null,
      trimReviewPrice: null,
      stretchSellPrice: null,
      safetyFloorPrice: input?.price == null ? null : plan.priceZones?.safetyFloorPrice ?? null,
    },
    guardrails: {
      ...(plan.guardrails || {}),
      upgradeTriggers: [],
      downgradeTriggers: [],
    },
  };
}
