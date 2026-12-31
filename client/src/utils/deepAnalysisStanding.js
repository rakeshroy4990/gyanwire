import { businessTypeFromStock, buildCompanyScorecard } from './deepAnalysisBusinessType.js';
import { comparableTaxonomy, knownTaxonomy } from './deepAnalysisTaxonomy.js';
import { companyMetric } from './deepAnalysisStockInput.js';


const symbolOf = stock => String(stock?.symbol || '').trim().toUpperCase();
const labelOf = value => String(value || '').trim().toLowerCase();
const knownSector = knownTaxonomy;
const sectorLabelOf = stock => {
  const sector=comparableTaxonomy(stock)?.[0];
  const labels=[stock?.fundamentals?.providerSector,stock?.fundamentals?.sector,stock?.masterSector,stock?.sector];
  return labels.find(v=>sector && labelOf(v)===sector) || labels.find(knownSector) || null;
};
const sectorOf = stock => labelOf(sectorLabelOf(stock));
const industryOf = stock => comparableTaxonomy(stock)?.[1] || '';

function scoredMetrics(stock, asOfToday, requirePublication = false) {
  const businessType = businessTypeFromStock(stock);
  const raw = stock?.fundamentals || null;
  const fundamentals = requirePublication && raw ? Object.fromEntries(Object.entries(raw).filter(([key, value]) => {
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim() && Number.isFinite(Number(value)))) return true;
    const metric = companyMetric(key, raw, asOfToday, true);
    return metric.status === 'ok' && Boolean(metric.source);
  })) : raw;
  const scores = {};
  const metrics = {};
  for (const row of buildCompanyScorecard({ businessType, fundamentals, asOfToday })) {
    if (row.status !== 'ok' || row.score == null) continue;
    scores[row.id] = row.score;
    metrics[row.id] = {
      id:row.id,score:row.score, label: row.id === 'nii' ? 'NII growth' : row.title,
      value: row.id === 'nii' ? `${fundamentals.nii_yoy_pct}% YoY` : row.headlineValue,
      period: row.period, sourceUrl: row.sourceUrl, comparisonSourceUrl: row.comparisonSourceUrl, calculation: row.calculation,
    };
  }
  return { businessType, scores, metrics };
}

// Provider snapshots can still be useful to read even if they cannot enter
// the publication-date-gated filing score. Keep the two concepts separate.
function reportedSnapshot(stock, date, businessType) {
  const f = stock?.fundamentals;
  if (!f || ['unknown', 'fund_or_trust'].includes(businessType)) return [];
  const fields = businessType === 'bank' || businessType === 'nbfc'
    ? [['roa_pct', 'ROA', '%'], ['roe_pct', 'ROE', '%'], ['nim', 'NIM', '%'], ['pb', 'P/B', 'x'], ['gnpa_pct', 'GNPA', '%'], ['nnpa_pct', 'NNPA', '%']]
    : businessType==='insurer' ? [['premium_growth_pct','Premium growth','%'],['vnb_margin_pct','VNB margin','%'],['persistency_pct','Persistency','%'],['solvency_ratio','Solvency','x'],['roe_pct','ROE','%'],['pb','P/B','x']]
    : [['revenue_yoy_pct', 'Revenue growth', '%'], ['roe_pct', 'ROE', '%'], ['roce_pct', 'ROCE', '%'], ['opm_pct', 'Operating margin', '%'], ['debt_to_equity', 'Debt/equity', 'x'], ['pe', 'P/E', 'x'], ['pb', 'P/B', 'x']];
  const cutoff = String(date).slice(0, 10);
  return fields.flatMap(([key, label, unit]) => {
    const value = f[key];
    if (value == null || value === '' || !Number.isFinite(Number(value))) return [];
    const e = f.metricEvidence?.[key];
    const source = e?.source || f.source;
    const observation = String(e?.retrievedAt || e?.publishedAt || e?.period || f.fetchedAt || f.as_of_date || '').slice(0, 10);
    if (!source || !/^\d{4}-\d{2}-\d{2}$/.test(observation) || observation > cutoff) return [];
    if (e?.publishedAt && String(e.publishedAt).slice(0, 10) > cutoff) return [];
    return [{ label, value: `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}${unit}`, observation, source }];
  });
}

function observedValuation(stock, date, businessType) {
  const f = stock?.fundamentals;
  const key = businessType === 'insurer' ? ['pev','p_ev','price_to_ev'].find(k=>Number(f?.[k])>0) : ['bank', 'nbfc'].includes(businessType) ? 'pb' : 'pe';
  if (!key) return null;
  const label = businessType==='insurer'?'P/EV':key === 'pb' ? 'P/B' : 'P/E';
  const value = Number(f?.[key]);
  const evidence = f?.metricEvidence?.[key];
  const observation = String(evidence?.retrievedAt || f?.fetchedAt || '').slice(0, 10);
  const cutoff = String(date).slice(0, 10);
  const days = (Date.parse(cutoff) - Date.parse(observation)) / 86400000;
  const source = evidence?.source || f?.source;
  if (!(value > 0) || !Number.isFinite(value) || !source || !Number.isFinite(days) || days < 0 || days > 7) return null;
  return { label, value, observation, source };
}

function sharedMean(left, right, panel = null) {
  const ids = (panel || Object.keys(left)).filter(id => left[id] != null && right[id] != null);
  if (!ids.length) return null;
  const leftMean = ids.reduce((sum, id) => sum + left[id], 0) / ids.length;
  const rightMean = ids.reduce((sum, id) => sum + right[id], 0) / ids.length;
  return { leftMean, rightMean, ids };
}

export function rankStanding({ stock, peers = [], asOfToday = null, reportedStock = stock } = {}) {
  const requirePublication = Boolean(stock?.marketSession);
  const date = stock?.marketSession?.asOf || asOfToday || new Date().toISOString().slice(0, 10);
  const self = scoredMetrics(stock, date, requirePublication);
  const classified = reportedStock?.isin && reportedStock?.peerClassification?.sourceUrl ? reportedStock.peerClassification : null;
  const symbol = symbolOf(stock);

  const candidates = new Map();
  const seenIsins = new Set([stock?.isin].filter(Boolean));
  for (const peer of peers || []) {
    if (peer?.valuationOnly || peer?.benchmarkPeer || peer?.candidatePeer) continue;
    const peerSymbol = symbolOf(peer);
    if (!peerSymbol || peerSymbol === symbol || candidates.has(peerSymbol) || (peer?.isin && seenIsins.has(peer.isin))) continue;
    const peerClass = peer?.isin && peer?.peerClassification?.sourceUrl ? peer.peerClassification : null;
    if (classified && (!peerClass || peerClass.group !== classified.group || (classified.industryCode && peerClass.industryCode !== classified.industryCode))) continue;
    const related = classified && peerClass.industry !== classified.industry;

    const sectorMatch = knownSector(sectorOf(stock)) && sectorOf(stock) === sectorOf(peer);
    const completeIndustryMatch=Boolean(industryOf(stock) && industryOf(peer) && industryOf(stock)===industryOf(peer));
    const industryMatch = completeIndustryMatch || !industryOf(stock) || !industryOf(peer);
    const other = scoredMetrics(peer, date, requirePublication);
    if ((!classified && (!sectorMatch || !industryMatch)) || other.businessType !== self.businessType) continue;
    if(peer.isin) seenIsins.add(peer.isin);
    const matchingIds = Object.keys(self.scores).filter(id => {
      const leftPeriod = self.metrics[id]?.period;
      const rightPeriod = other.metrics[id]?.period;
      return other.scores[id] != null && (!leftPeriod || !rightPeriod || leftPeriod === rightPeriod);
    });
    const shared = other.businessType === self.businessType && (classified ? !related : completeIndustryMatch || (!requirePublication && industryMatch)) ? sharedMean(self.scores, other.scores, matchingIds) : null;
    candidates.set(peerSymbol, { symbol: peerSymbol, related, peerClass, shared, metrics: other.metrics, scores: other.scores, snapshot: reportedSnapshot(peer, date, self.businessType), valuation: observedValuation(peer, date, self.businessType), referenceOnly: Boolean(peer.referenceOnly) });
  }
  // Where possible compare every scored candidate on the identical metric panel
  // rather than rewarding a peer simply because fewer figures were published.
  const usable = [...candidates.values()].filter(row => row.shared && !row.related);
  // A sparse outlier should not erase the common panel of three other peers.
  // Choose an eligible cohort by metric coverage, then the number of peers.
  const ids = Object.keys(self.scores);
  const minimum = classified || requirePublication ? 3 : 1;
  let panel = [], cohort = [];
  for (let mask=1; mask<(1<<ids.length); mask++) {
    const subset=ids.filter((_,i)=>mask & (1<<i));
    if (subset.length<minimum || subset.length<panel.length) continue;
    const group=usable.filter(row=>subset.every(id=>row.shared.ids.includes(id)));
    if (group.length>=3 && (subset.length>panel.length || group.length>cohort.length)) {
      panel=subset; cohort=group;
    }
  }
  if (panel.length) {
    for (const row of usable) row.shared = cohort.includes(row) ? sharedMean(self.scores, row.scores, panel) : null;
  }
  const ordered = [...candidates.values()].sort((a, b) =>
    Number(Boolean(a.related)) - Number(Boolean(b.related)) || (b.shared?.rightMean ?? -1) - (a.shared?.rightMean ?? -1)
    || (b.shared?.ids.length ?? 0) - (a.shared?.ids.length ?? 0)
    || (b.snapshot?.length ?? 0) - (a.snapshot?.length ?? 0)
    || Number(a.referenceOnly) - Number(b.referenceOnly)
    || (a.referenceOnly && b.referenceOnly ? 0 : a.symbol.localeCompare(b.symbol)));
  // Imported industry members all belong to a verified common industry. Rank the entire eligible common panel.
  const top = classified?.industryCode ? ordered : ordered.slice(0, 3);
  const comparable = top.filter(row => row.shared && !row.related);
  // A rank is a place in the sample, not a quality score. Do not punish close
  // scores with an artificial zero percentile. Require a common panel.
  const score = comparable.length >= 3 && panel.length >= (classified || requirePublication ? 3 : 1)
    ? Math.round(panel.reduce((sum, id) => sum + self.scores[id], 0) / panel.length) : null;
  const rankPosition = score == null ? null : 1 + comparable.filter(row => Math.round(row.shared.rightMean) > score).length;
  const rankTied = score != null && comparable.some(row => Math.round(row.shared.rightMean) === score);
  const currentIds = panel.length ? panel : Object.keys(self.metrics);
  const currentMetrics = currentIds.map(id => self.metrics[id]).filter(Boolean);
  const currentRow = { symbol, current: true };
  if (currentMetrics.length) currentRow.metrics = currentMetrics;
  else {
    const snapshot = reportedSnapshot(reportedStock, date, self.businessType);
    if (snapshot.length) currentRow.snapshot = snapshot;
  }
  if (panel.length) currentRow.currentScore = Math.round(panel.reduce((sum, id) => sum + self.scores[id], 0) / panel.length);
  const currentValuation = observedValuation(reportedStock, date, self.businessType);
  if (currentValuation) currentRow.valuation = currentValuation;
  return {
    score,
    peerCount: comparable.length,
    rankPosition,
    rankTied,
    sharedPanelSize: panel.length,
    businessType: self.businessType,
    sector: classified?.group || sectorLabelOf(stock),
    peerClassification: classified,
    directCount: classified ? [...candidates.values()].filter(row=>!row.related).length : null,
    relatedCount: classified ? [...candidates.values()].filter(row=>row.related).length : null,
    statusLabel: score == null
      ? classified ? 'Direct peers insufficient for a rank' : 'No rank — need 3 same-type peers on a common metric panel'
      : `${rankTied ? 'Tied ' : ''}#${rankPosition} of ${comparable.length + 1} same-type companies`,
    comparisonRows: [
      currentRow,
      ...top.map(row => ({
        symbol: row.symbol,
        current: false,
        relatedPeer: Boolean(row.related),
        peerClassification: row.peerClass,
        peerScore: row.shared ? Math.round(row.shared.rightMean) : null,
        currentScore: row.shared ? Math.round(row.shared.leftMean) : null,
        sharedMetrics: row.shared?.ids.length ?? 0,
        gap: row.shared ? Math.round(row.shared.rightMean) - Math.round(row.shared.leftMean) : null,
        strongerMetrics: (row.shared?.ids || []).filter(id => row.scores[id] > self.scores[id]).map(id => row.metrics[id]?.label || id),
        weakerMetrics: (row.shared?.ids || []).filter(id => row.scores[id] < self.scores[id]).map(id => row.metrics[id]?.label || id),
        valuation: row.valuation || null,
        valuationGapPct: !row.related && row.valuation && currentValuation
          && row.valuation.label === currentValuation.label
          && row.valuation.observation === currentValuation.observation
          && row.valuation.source === currentValuation.source
          ? (row.valuation.value / currentValuation.value - 1) * 100 : null,
        referenceOnly: row.referenceOnly,
        metrics: (row.shared?.ids || Object.keys(row.metrics || {})).map(id => row.metrics?.[id]).filter(Boolean),
        snapshot: row.snapshot || [],
      })),
    ],
  };
}
