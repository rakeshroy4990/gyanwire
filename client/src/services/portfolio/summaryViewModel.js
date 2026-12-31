import { classifySymbol } from '../concentration/sectorMap.js';
import { isSectorId, matchPublishedSector } from '../concentration/universe.js';
import { gapToCap, holdingQuality } from './leverage.js';
import { THRESHOLDS as T } from './thresholds.js';

function asNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(asNumber(value, 0))));
}

function normalizeConfidence(raw) {
  const level = String(raw || '').toLowerCase();
  if (level === 'low' || level === 'medium' || level === 'high') return level;
  return 'low';
}

function coverageAsPercent(value) {
  if (value == null || value === '') return 0;
  const n = asNumber(value, NaN);
  if (!Number.isFinite(n)) return 0;
  if (n <= 1) return Math.round(n * 1000) / 10;
  return Math.round(n * 10) / 10;
}

function riskFromChips(chips) {
  const hit = (chips || []).find((chip) => /risk/i.test(String(chip || '')));
  return hit ? String(hit) : '';
}

function rowsFrom(rawData) {
  if (Array.isArray(rawData?.rows)) return rawData.rows;
  if (Array.isArray(rawData?.simulation?.rows)) return rawData.simulation.rows;
  return [];
}

function holdingsValueFrom(rawData, rows) {
  if (rawData?.holdingsValue != null) return asNumber(rawData.holdingsValue, 0);
  if (rawData?.stats?.totalValue != null) return asNumber(rawData.stats.totalValue, 0);
  return rows.reduce((sum, row) => sum + asNumber(row?.value, 0), 0);
}

function overCapFromRows(rows, capRatio) {
  return rows
    .filter((row) => row && row.inScore !== false && asNumber(row.weight, 0) > capRatio)
    .map((row) => String(row.symbol || '').trim())
    .filter(Boolean);
}

function deepLosersFromRows(rows) {
  return rows.filter((row) => {
    const ret = row?.returnPct;
    return ret != null && Number.isFinite(Number(ret)) && Number(ret) <= -T.DEEP_LOSS;
  }).length;
}

function pillarValue(pillars, key) {
  const hit = (pillars || []).find((pillar) => pillar?.key === key);
  return clampScore(hit?.score);
}

function heldSymbolsFrom(rows) {
  return rows
    .map((row) => String(row?.symbol || '').trim())
    .filter(Boolean);
}

/**
 * Universe sector for a holding.
 * A listed symbol wins. Otherwise the same word patterns run on the sector label,
 * the company name, and the ticker, so an unlisted cement or construction name still counts.
 */
export function spreadSector(row) {
  if (row?.sectorDirectoryOnly) {
    const verified = String(row.sector || '').trim();
    return verified ? (matchPublishedSector(verified) || (isSectorId(verified) ? verified : '')) : '';
  }
  const classified = classifySymbol(row?.symbol);
  if (classified?.sector && classified.sector !== 'Unclassified') return classified.sector;
  const text = [row?.sector, row?.name, row?.symbol].filter(Boolean).join(' ');
  const matched = matchPublishedSector(text);
  if (matched) return matched;
  const raw = String(row?.sector || '').trim();
  return isSectorId(raw) ? raw : '';
}

/** Percent of mapped equity per sector (0–100). Unmapped rows are left out. */
export function mappedSectorWeightsFrom(rows = []) {
  const mapped = (rows || [])
    .map((row) => ({ row, sector: spreadSector(row) }))
    .filter((item) => item.sector);
  const total = mapped.reduce((sum, item) => sum + asNumber(item.row?.value, 0), 0);
  const weights = {};
  if (!(total > 0)) return weights;
  for (const item of mapped) {
    weights[item.sector] = (weights[item.sector] || 0) + asNumber(item.row.value, 0);
  }
  for (const sector of Object.keys(weights)) {
    const pct = (weights[sector] / total) * 100;
    weights[sector] = pct > 0 ? Math.max(0.1, Math.round(pct * 10) / 10) : 0;
  }
  return weights;
}

/**
 * Spread-card maths only. Does not change extraHoldingsCount / newMoneyInr.
 * perHoldingInr = floor(newMoney / extra), then capped at soft-cap share of (book + new money).
 */
export function buildSpreadBlock({
  extraHoldingsCount = 0,
  newMoneyInr = 0,
  capPct = 7,
  coveragePct = 0,
  rows = [],
  portfolioValueInr = null,
} = {}) {
  const extra = Math.max(0, Math.round(asNumber(extraHoldingsCount, 0)));
  const newMoney = Math.max(0, asNumber(newMoneyInr, 0));
  const cap = asNumber(capPct, 7) || 7;
  const coverage = asNumber(coveragePct, 0);
  const heldSymbols = heldSymbolsFrom(rows);
  const mappedSectorWeights = mappedSectorWeightsFrom(rows);

  const hasPortfolioValue = portfolioValueInr != null && Number.isFinite(Number(portfolioValueInr));
  // TODO(spread-step-2): portfolio value missing → leave cap uncapped
  const portfolio = hasPortfolioValue ? Math.max(0, asNumber(portfolioValueInr, 0)) : null;

  const uncapped = extra === 0 ? 0 : Math.floor(newMoney / extra);
  let capAmountInr = Number.POSITIVE_INFINITY;
  let perHoldingInr = uncapped;
  let perHoldingWasCapped = false;

  if (portfolio != null) {
    capAmountInr = Math.floor((cap / 100) * (portfolio + newMoney));
    perHoldingInr = Math.min(uncapped, capAmountInr);
    perHoldingWasCapped = uncapped > capAmountInr;
  }

  return {
    extraHoldingsCount: extra,
    newMoneyInr: newMoney,
    perHoldingInr,
    capAmountInr,
    perHoldingWasCapped,
    heldSymbols,
    mappedSectorWeights,
    coveragePct: coverage,
  };
}

/**
 * Pure adapter: existing portfolio insights / measured fields → Summary presentation model.
 * Never throws. Missing fields become 0 / [] / safe strings.
 */
export function buildSummaryViewModel(rawData = {}) {
  const data = rawData && typeof rawData === 'object' ? rawData : {};
  const scoreObj = data.score && typeof data.score === 'object' ? data.score : null;
  const score = clampScore(scoreObj?.total ?? data.total ?? data.score);
  const goodThreshold = Math.round(asNumber(data.goodThreshold, T.SCORE_GOOD)) || T.SCORE_GOOD;

  const riskLabel = String(
    data.riskLabel
    || riskFromChips(data.verdict?.chips)
    || 'Moderate risk',
  );

  const confidence = normalizeConfidence(
    data.confidence
    || scoreObj?.confidence?.level
    || data.score?.confidence?.level,
  );

  const coveragePct = coverageAsPercent(
    data.coveragePct
    ?? data.visuals?.sectorCoverage
    ?? data.sectorCoverage,
  );

  const pillars = scoreObj?.pillars || data.pillars || [];
  const subScores = [
    {
      key: 'diversification',
      label: 'Diversification',
      value: data.subScores?.find?.((s) => s.key === 'diversification')?.value != null
        ? clampScore(data.subScores.find((s) => s.key === 'diversification').value)
        : pillarValue(pillars, 'diversification'),
    },
    {
      key: 'concentration',
      label: 'Concentration & hygiene',
      value: data.subScores?.find?.((s) => s.key === 'concentration')?.value != null
        ? clampScore(data.subScores.find((s) => s.key === 'concentration').value)
        : pillarValue(pillars, 'concentration'),
    },
  ];

  const capPct = Math.round(asNumber(data.capPct, T.SINGLE_STOCK_OK * 100) * 10) / 10 || 7;
  const capRatio = capPct / 100;
  const rows = rowsFrom(data);

  let overCapHoldings = Array.isArray(data.overCapHoldings)
    ? data.overCapHoldings.map((name) => String(name || '').trim()).filter(Boolean)
    : overCapFromRows(rows, capRatio);

  let newMoneyInr = data.newMoneyInr != null ? Math.max(0, asNumber(data.newMoneyInr, 0)) : null;
  let extraHoldingsCount = data.extraHoldingsCount != null
    ? Math.max(0, Math.round(asNumber(data.extraHoldingsCount, 0)))
    : null;

  if (newMoneyInr == null || extraHoldingsCount == null) {
    const gap = gapToCap(
      { holdingsValue: holdingsValueFrom(data, rows), rows },
      capRatio,
    );
    if (newMoneyInr == null) newMoneyInr = Math.max(0, asNumber(gap.newMoney, 0));
    if (extraHoldingsCount == null) extraHoldingsCount = Math.max(0, Math.round(asNumber(gap.names, 0)));
  }

  let deepLosersCount = data.deepLosersCount != null
    ? Math.max(0, Math.round(asNumber(data.deepLosersCount, 0)))
    : Array.isArray(data.deepLosers)
      ? data.deepLosers.length
      : deepLosersFromRows(rows);

  const news = data.news || data.simulation?.news || [];
  const overCapAllStrong = overCapHoldings.length > 0 && overCapHoldings.every((symbol) => {
    const row = rows.find((item) => String(item?.symbol || '').toUpperCase() === String(symbol).toUpperCase());
    return holdingQuality(row || { symbol }, { news }) === 'strong';
  });

  const pointsToGood = Math.max(0, goodThreshold - score);

  const portfolioValueInr = (() => {
    if (data.holdingsValue != null && Number.isFinite(Number(data.holdingsValue))) {
      return asNumber(data.holdingsValue, 0);
    }
    if (data.stats?.totalValue != null && Number.isFinite(Number(data.stats.totalValue))) {
      // Prefer equity book for the soft-cap dilution math when we can sum row values.
      const fromRows = rows.reduce((sum, row) => sum + asNumber(row?.value, 0), 0);
      if (fromRows > 0) return fromRows;
      return asNumber(data.stats.totalValue, 0);
    }
    if (rows.some((row) => row?.value != null)) {
      return rows.reduce((sum, row) => sum + asNumber(row?.value, 0), 0);
    }
    return null;
  })();

  const spread = buildSpreadBlock({
    extraHoldingsCount,
    newMoneyInr,
    capPct,
    coveragePct,
    rows,
    portfolioValueInr,
  });

  return {
    score,
    goodThreshold,
    riskLabel,
    confidence,
    coveragePct,
    subScores,
    overCapHoldings,
    capPct,
    newMoneyInr,
    extraHoldingsCount,
    deepLosersCount,
    pointsToGood,
    overCapAllStrong,
    spread,
  };
}
