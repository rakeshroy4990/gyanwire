import { resolvedIssuer } from "./deepAnalysisAvailability.js";
// A research-only financial growth score. Never feeds trade sizing or price-based ratings.
import { comparableTaxonomy, knownTaxonomy, samePeerIndustry } from './deepAnalysisTaxonomy.js';
import { buildPeerUniverse } from './deepAnalysisPeerUniverse.js';
import { businessTypeFromStock } from './deepAnalysisBusinessType.js';

const annual = (id, label, weight, recent = null) => ({ id, label, weight, recent, annual: true });
const recent = (id, label, weight, key) => ({ id, label, weight, recent: key, annual: false });
const common = [
  annual('revenue', 'Revenue', 25, 'revenue_yoy_pct'),
  annual('profit', 'Net profit', 20, 'earnings_yoy_pct'),
  annual('eps', 'Diluted EPS', 25),
  annual('operating_income', 'Operating income', 10),
  annual('cfo', 'Operating cash flow', 12),
  annual('fcf', 'Free cash flow', 8),
];
const lenders = [
  annual('revenue', 'Reported revenue', 10, 'revenue_yoy_pct'),
  annual('profit', 'Net profit', 20, 'earnings_yoy_pct'),
  annual('eps', 'Diluted EPS', 20),
  annual('equity', 'Shareholders’ equity', 10),
];
function definitions(type) {
  if (type === 'bank') return [...lenders,
    recent('nii', 'Net interest income', 20, 'nii_yoy_pct'),
    recent('loan', 'Loans / advances', 10, 'loan_growth_pct'),
    recent('deposit', 'Deposits', 10, 'deposit_growth_pct')];
  if (type === 'nbfc') return [...lenders,
    recent('aum', 'Assets under management', 25, 'aum_growth_pct'),
    recent('nii', 'Net interest income', 15, 'nii_yoy_pct')];
  if (type === 'insurer') return [
    annual('revenue', 'Reported revenue', 15, 'revenue_yoy_pct'),
    annual('profit', 'Net profit', 25, 'earnings_yoy_pct'),
    annual('eps', 'Diluted EPS', 25),
    annual('equity', 'Shareholders’ equity', 10),
    recent('premium', 'Premium income', 25, 'premium_growth_pct')];
  return common;
}

const day = 86400000;
const iso = v => /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null;
const age = (end, start) => end && start ? (Date.parse(end) - Date.parse(start)) / day : NaN;
const norm = v => String(v || '').trim().toLowerCase();
const identity = stock => norm(stock?.symbol);
const sector = stock => comparableTaxonomy(stock)?.[0] || norm([stock?.fundamentals?.sector,stock?.masterSector,stock?.sector].find(knownTaxonomy));
const validSector = knownTaxonomy;

// Absolute scoring calibrated so 0% = 4, 10% = 6, 20% = 8, 30% = 10.
// Losses and extreme base effects cannot dominate the score.
export const growthMetricScore = pct => Math.max(0, Math.min(10, 4 + pct / 5));
const round = value => Math.round(value * 10) / 10;

function observation(stock, key, cutoff, years = null) {
  const date = iso(cutoff);
  const endTime = Date.parse(String(cutoff).includes('T') ? cutoff : `${date}T23:59:59.999Z`);
  const f = stock?.fundamentals || {};
  const raw = f[key];
  if (raw == null || raw === '' || typeof raw === 'boolean' || !Number.isFinite(Number(raw))) return null;
  const e = f.metricEvidence ? f.metricEvidence[key] : {
    source: f.source, period: f.as_of_date, publishedAt: f.published_at, retrievedAt: f.fetchedAt,
  };
  if (!e?.source) return null;
  const period = iso(e.period);
  const published = iso(e.publishedAt);
  const retrieved = iso(e.retrievedAt);
  const days = age(date, period);
  if (!Number.isFinite(days) || days < 0 || days > (years ? 550 : 200)) return null;
  const verified = published && age(date, published) >= 0 && age(published, period) >= 0 && Date.parse(e.publishedAt) <= endTime;
  const provider = ['yahoo_live_fundamentals', 'tickertape'].includes(norm(e.source));
  const observed = !e.publishedAt && provider && age(date, retrieved) >= 0 && age(date, retrieved) <= 7 && Date.parse(e.retrievedAt) <= endTime;
  if (!verified && !observed) return null;
  // Annual claims need real fiscal endpoints. Never use price/TTM as an FY baseline.
  if (years && (e.basis !== 'annual_statement' || !iso(e.comparisonPeriod)
    || Math.abs(age(period, iso(e.comparisonPeriod)) - 365.25 * years) > 2)) return null;
  return {
    key, value: Number(raw), score: growthMetricScore(Number(raw)), period,
    comparisonPeriod: iso(e.comparisonPeriod), source: e.source,
    basis: years ? 'annual_statement' : (e.calculation || 'provider YoY'),
    verified: Boolean(verified), observed: Boolean(observed),
    retrievalDate: retrieved, calculation: e.calculation || null,
    sourceUrl: /^https:\/\//i.test(e.sourceUrl || '') ? e.sourceUrl : null,
  };
}

function profile(stock, cutoff, type) {
  return definitions(type).map(def => {
    const values = {};
    if (def.annual) for (const years of [1, 3, 5]) {
      values[years] = observation(stock, `growth_${def.id}_${years}y_pct`, cutoff, years);
    }
    if (def.recent) values.recent = observation(stock, def.recent, cutoff);
    // Separate filing-based quarterly measures are a fallback; never synthesize
    // diluted EPS from net profit or substitute YTD growth for a quarter.
    if (def.id==='profit' && !values.recent) values.recent=observation(stock,'reported_profit_yoy_pct',cutoff);
    if (def.id==='eps') values.recent=observation(stock,'diluted_eps_yoy_pct',cutoff);
    // One score per economic measure; prefer durable growth rather than counting
    // overlapping time windows three times. Never substitute a missing figure with zero.
    const primary = values[3] || values[5] || values[1] || values.recent || null;
    const acceleration = values[1] && values[3] && values[1].period === values[3].period
      && values[1].source === values[3].source && values[1].verified === values[3].verified
      ? round(values[1].value - values[3].value) : null;
    return { ...def, values, primary, acceleration, score: primary ? round(primary.score) : null };
  });
}

function weighted(rows, valueOf = row => row.primary?.score) {
  const used = rows.filter(row => valueOf(row) != null);
  const weight = used.reduce((sum, row) => sum + row.weight, 0);
  return { score: used.length >= 2 && weight >= 50
    ? round(used.reduce((sum, row) => sum + valueOf(row) * row.weight, 0) / weight) : null,
  weight, count: used.length };
}

function comparable(a, b) {
  return a && b && a.key === b.key && a.period === b.period
    && a.comparisonPeriod === b.comparisonPeriod && a.basis === b.basis
    && a.verified === b.verified && norm(a.source) === norm(b.source);
}

export function buildFinancialGrowth({ stock, peers = [], asOf = new Date().toISOString() } = {}) {
  if (!resolvedIssuer(stock)) return null;
  const cutoff = stock.marketSession?.asOf || asOf;
  const classify = company => {
    const type = businessTypeFromStock(company);
    const category = sector(company);
    // Many operating sectors do not need a bespoke finance scorecard. Use the
    // generic growth model when the sector is known and non-financial.
    return type === 'unknown' && validSector(category) && !/financ|bank|insurance|fund|trust/.test(category)
      ? 'general' : type;
  };
  const type = classify(stock);
  if (['fund_or_trust', 'unknown'].includes(type)) return { symbol: stock.symbol, type, unsupported: true };
  const rows = profile(stock, cutoff, type);
  const overall = weighted(rows);
  const candidates = new Map();
  const seenIsins = new Set([stock.isin].filter(Boolean));
  for (const peer of peers || []) {
    if (peer?.valuationOnly || peer?.relatedPeer) continue;
    const sym = identity(peer);
    if (!sym || sym === identity(stock) || candidates.has(sym) || peer.referenceOnly || (peer.isin && seenIsins.has(peer.isin))
      || !samePeerIndustry(stock,peer)
      || classify(peer) !== type) continue;
    if (peer.isin) seenIsins.add(peer.isin);
    // The peer request can complete after the selected-stock snapshot.
    const other = profile(peer, asOf, type);
    const matching = rows.filter(row => row.primary && other.some(o => o.id === row.id &&
      Object.values(o.values).some(val => comparable(row.primary, val))));
    candidates.set(sym, { symbol: peer.symbol, other, matching });
  }
  // At most seven groups: enumerate shared panels, select the largest eligible
  // peer cohort, then greatest weight. This avoids an order-dependent small rank.
  const available = rows.filter(row => row.primary);
  let panel = [], eligible = [], bestWeight = 0;
  for (let mask = 1; mask < (1 << available.length); mask++) {
    const shared = available.filter((_, i) => (mask & (1 << i)) !== 0);
    const coverage = weighted(shared);
    if (coverage.score == null) continue;
    const group = [...candidates.values()].filter(candidate => shared.every(row => candidate.matching.includes(row)));
    if (group.length > eligible.length || (group.length === eligible.length && coverage.weight > bestWeight)) {
      panel = shared; eligible = group; bestWeight = coverage.weight;
    }
  }
  const sampleScore = eligible.length ? weighted(panel).score : null;
  const panelScore = eligible.length >= 3 ? sampleScore : null;
  const sample = sampleScore == null ? [] : [
    { symbol: stock.symbol, score: sampleScore, current: true },
    ...eligible.map(candidate => ({ symbol: candidate.symbol, score: weighted(panel, row => {
      const other = candidate.other.find(o => o.id === row.id);
      return Object.values(other.values).find(v => comparable(row.primary, v))?.score;
    }).score })),
  ].sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
  return { symbol: stock.symbol, type, rows, score: overall.score, coverage: overall.weight,
    count: overall.count, provisional: rows.some(r => r.primary?.observed),
    rank: panelScore == null ? null : 1 + sample.filter(r => r.score > panelScore).length,
    identifiedPeerCount: buildPeerUniverse(stock,peers.filter(peer=>!peer?.valuationOnly),asOf)?.directCount ?? candidates.size,
    rankScore: panelScore, ranking:panelScore==null?[]:sample, comparisonSample:sample, samplePanel:sample.length?panel.map(r=>r.label):[], candidateCount: candidates.size,
    peerCounts: {received: (peers || []).filter(peer=>!peer?.valuationOnly).length, comparable: eligible.length},
    panel: panelScore == null ? [] : panel.map(r => r.label),
  };
}
