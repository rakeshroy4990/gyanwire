import { BUSINESS_TYPE_OVERRIDES } from './deepAnalysisBusinessOverrides.js';
import { comparableTaxonomy, samePeerIndustry } from './deepAnalysisTaxonomy.js';
import { bankPbModelReference, scoreCompanyMetric, scoreValuationForType } from './deepAnalysisMetricScore.js';
import { scoreLabel } from './deepAnalysisScoreLabel.js';


const COMPANY_STALE_DAYS = 200;

const TYPES = new Set([
  'bank',
  'nbfc',
  'insurer',
  'market_services',
  'it_software',
  'order_driven',
  'general',
  'asset_heavy_services',
  'fund_or_trust',
  'unknown',
]);

export const SCORECARD_METRICS = {
  bank: [
    ['nii', 'NII', ['nii', 'net_interest_income']],
    ['loanDepositGrowth', 'Loan and deposit growth', ['loan_growth_pct', 'deposit_growth_pct']],
    ['nim', 'NIM', ['nim']],
    ['costToIncome', 'Cost-to-income', ['cost_to_income', 'cost_to_income_pct']],
    ['roa', 'ROA', ['roa_pct', 'roa']],
    ['gnpa', 'GNPA', ['gnpa', 'gnpa_pct']],
    ['nnpa', 'NNPA', ['nnpa', 'nnpa_pct']],
    ['cet1', 'CET1', ['cet1', 'cet1_pct']],
    ['casa', 'CASA', ['casa', 'casa_pct']],
  ],
  nbfc: [
    ['aumGrowth', 'AUM growth', ['aum_growth_pct']],
    ['nim', 'NIM', ['nim']],
    ['roa', 'ROA', ['roa_pct', 'roa']],
    ['gnpa', 'GNPA', ['gnpa', 'gnpa_pct']],
    ['creditCost', 'Credit cost', ['credit_cost', 'credit_cost_pct']],
    ['capitalRatio', 'Capital ratio', ['capital_ratio', 'crar']],
    ['borrowingMix', 'Borrowing mix', ['borrowing_mix']],
  ],
  insurer: [
    ['premiumGrowth', 'Premium growth', ['premium_growth_pct']],
    ['vnbMargin', 'VNB margin', ['vnb_margin', 'vnb_margin_pct']],
    ['persistency', 'Persistency', ['persistency', 'persistency_pct']],
    ['solvency', 'Solvency', ['solvency', 'solvency_ratio']],
  ],
  market_services: [
    ['revenueGrowth', 'Revenue growth', ['revenue_yoy_pct']],
    ['operatingMargin', 'Operating margin', ['opm_pct']],
    ['roe', 'ROE', ['roe_pct']],
    ['volumeDriver', 'Volume driver', ['volume_driver']],
    ['clientConcentration', 'Client concentration', ['client_concentration']],
  ],
  it_software: [
    ['ccGrowth', 'Constant-currency growth', ['cc_growth_pct', 'constant_currency_growth_pct']],
    ['ebitMargin', 'EBIT margin', ['ebit_margin_pct']],
    ['dealWins', 'Deal wins', ['deal_wins']],
    ['attrition', 'Attrition', ['attrition_pct']],
    ['cashConversion', 'Cash conversion', ['cfo_to_pat']],
  ],
  order_driven: [
    ['orderBook', 'Order book', ['order_book', 'order_book_cr']],
    ['orderInflow', 'Order inflow', ['order_inflow', 'order_inflow_cr']],
    ['bookToBill', 'Book-to-bill', ['book_to_bill']],
    ['roce', 'ROCE', ['roce_pct', 'roce']],
    ['receivableDays', 'Receivable days', ['receivable_days']],
    ['cashConversion', 'Cash conversion', ['cfo_to_pat']],
  ],
  general: [
    ['salesGrowth', 'Sales growth', ['revenue_yoy_pct']],
    ['ebitdaMargin', 'EBITDA margin', ['ebitda_margin_pct']],
    ['roce', 'ROCE', ['roce_pct', 'roce']],
    ['debtEquity', 'Debt/equity', ['debt_to_equity']],
    ['interestCover', 'Interest cover', ['interest_coverage']],
    ['workingCapitalDays', 'Working-capital days', ['working_capital_days']],
    ['cashConversion', 'Cash conversion', ['cfo_to_pat']],
  ],
  asset_heavy_services: [
    ['occupancy', 'Occupancy or revenue per unit', ['occupancy_pct', 'revenue_per_unit']],
    ['ebitdaMargin', 'EBITDA margin', ['ebitda_margin_pct']],
    ['leaseAdjustedDebt', 'Lease-adjusted debt', ['lease_adjusted_debt']],
    ['cashFlow', 'Cash flow', ['operating_cashflow', 'cfo_to_pat']],
  ],
  fund_or_trust: [],
  unknown: [],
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

function text(value) {
  return String(value || '').trim();
}

function num(value) {
  if (value == null || (typeof value === 'string' && value.trim() === '')) return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function blobOf(sector, industry) {
  return `${sector || ''} ${industry || ''}`.toLowerCase();
}

export function getBusinessType({
  symbol = '',
  sector = '',
  industry = '',
  name = '',
  overrides = BUSINESS_TYPE_OVERRIDES,
} = {}) {
  const key = text(symbol).toUpperCase();
  const override = key && overrides ? overrides[key] : null;
  if (override && TYPES.has(override)) return override;

  const typeBlob = blobOf(sector, industry).trim();
  const nameBlob = text(name).toLowerCase();
  const blob = `${typeBlob} ${nameBlob}`.trim();
  if (!blob || blob === 'nse/bse') return 'unknown';
  if (/\b(etf|reit|bees|gold bond|sovereign gold)\b/.test(blob)) return 'fund_or_trust';
  if (!text(industry) && /^(silver|gold)$/.test(text(sector).toLowerCase())) return 'fund_or_trust';
  if (/\b(depository|registrar)\b/.test(nameBlob)) return 'market_services';

  const classified = classifyOperatingBusiness(typeBlob && typeBlob !== 'nse/bse' ? typeBlob : nameBlob, sector, industry);
  if (classified) return classified;
  if (isGeneralOperatingBusiness(typeBlob && typeBlob !== 'nse/bse' ? typeBlob : nameBlob, sector, industry)) {
    return 'general';
  }
  return 'unknown';
}

function isGeneralOperatingBusiness(blob, sector, industry) {
  if (!blob) return false;
  if (/\b(pharma|pharmaceutical|drug manufacturer|drugs?|chemicals?|agrochemicals?|pesticides?|fertili[sz]ers?|automobile|auto parts|auto manufacturers|auto & truck|consumer|retail|household|packaged foods|beverages|apparel)\b/.test(blob)) {
    return true;
  }
  const sectorText = text(sector).toLowerCase();
  if (/^consumer/.test(sectorText) && text(industry)) return true;
  if (sectorText === 'healthcare' && /\bdrug/.test(text(industry).toLowerCase())) return true;
  if (sectorText === 'basic materials' && /\bchemical/.test(text(industry).toLowerCase())) return true;
  return false;
}

function classifyOperatingBusiness(blob, sector, industry) {
  if (!blob) return null;
  if (/\bbanks?\b/.test(blob)) return 'bank';
  if (/\b(nbfc|non[- ]banking|housing finance|mortgage finance|credit services|microfinance)\b/.test(blob)) return 'nbfc';
  if (/\binsurance\b/.test(blob) && !/\bbrokers?\b/.test(blob)) return 'insurer';
  if (/\b(capital markets|stock exchanges|financial data|depository|registrar)\b/.test(blob)) {
    return 'market_services';
  }
  if (/\b(software|information technology|it services)\b/.test(blob) || /^it$/.test(text(sector).toLowerCase())) {
    return 'it_software';
  }
  if (/\b(industrial machinery|electrical equipment|aerospace|defen[cs]e|shipbuilding)\b/.test(blob)) return 'order_driven';
  if (/\b(lodging|hotel|hospitality|co-?working|rental & leasing)\b/.test(blob)) {
    return 'asset_heavy_services';
  }
  if (/\b(financial services|financials)\b/.test(blob) && !text(industry)) return 'unknown';
  return null;
}

function filingValue(fundamentals, keys) {
  if (!fundamentals || !text(fundamentals.source)) return null;
  for (const key of keys) {
    const value = num(fundamentals[key]);
    if (value != null) return value;
  }
  return null;
}

function formatMetric(value, id, businessType) {
  if (value == null) return 'Not available';
  if (businessType === 'bank') {
    if (id === 'nii') return `₹${value.toLocaleString('en-IN')} crore`;
    return `${value}%`;
  }
  if (id === 'solvency') return `${value}x`;
  if (id === 'persistency') return `${value}%`;
  if (['revenueGrowth', 'salesGrowth', 'ccGrowth', 'premiumGrowth', 'aumGrowth',
    'operatingMargin', 'ebitMargin', 'ebitdaMargin', 'vnbMargin', 'roe', 'roce',
    'roa', 'nim', 'gnpa', 'attrition', 'occupancy'].includes(id)) return `${value}%`;
  return String(value);
}

function isoDate(value) {
  const textValue = text(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(textValue) ? textValue : null;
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

function filingStatus(value, period, asOfToday) {
  if (value == null) return 'missing';
  const age = daysBetween(period, asOfToday);
  if (age != null && age > COMPANY_STALE_DAYS) return 'stale';
  return 'ok';
}

// Live provider observations can support a *provisional* current rating,
// but are never promoted to publication evidence or used in historical replay.
const LIVE_PROVIDER_SOURCES = new Set(['YAHOO_LIVE_FUNDAMENTALS', 'TICKERTAPE']);
const LIVE_OBSERVATION_DAYS = 7;
const INDEPENDENT_OBSERVED_CHECKS = new Set([
  'salesGrowth', 'revenueGrowth', 'ccGrowth', 'aumGrowth', 'premiumGrowth', 'operatingMargin',
  'ebitMargin', 'ebitdaMargin', 'roe', 'roce', 'nim', 'roa', 'gnpa', 'nnpa',
  'cet1', 'casa', 'costToIncome', 'interestCover', 'debtEquity', 'workingCapitalDays',
  'creditCost', 'capitalRatio', 'vnbMargin', 'persistency', 'solvency', 'receivableDays',
  'occupancy', 'attrition', 'clientConcentration',
]);

function liveProviderObservation(raw, key, asOf) {
  if (!raw || !key) return null;
  const field = raw.metricEvidence?.[key];
  // A merged stock's global retrieval date must not be assigned to another source's field.
  const source = text(raw.metricEvidence ? field?.source : raw.source);
  const retrievedAt = raw.metricEvidence ? field?.retrievedAt : raw.fetchedAt;
  const publication = raw.metricEvidence ? field?.publishedAt : (raw.published_at ?? raw.publishedAt);
  const period = isoDate(raw.metricEvidence ? field?.period : raw.as_of_date);
  const value = num(raw[key]);
  const observedDate = isoDate(retrievedAt);
  const today = isoDate(asOf);
  const cutoff = String(asOf || '').includes('T') ? Date.parse(asOf) : Date.parse(`${today}T23:59:59.999Z`);
  const retrieved = Date.parse(retrievedAt);
  if (value == null || !LIVE_PROVIDER_SOURCES.has(source.toUpperCase()) || publication
    || !observedDate || !today || !Number.isFinite(cutoff) || !Number.isFinite(retrieved)
    || retrieved > cutoff || cutoff - retrieved > LIVE_OBSERVATION_DAYS * 86400000
    || (period && (period > today || daysBetween(period, today) > COMPANY_STALE_DAYS))) return null;
  return { value, source, observedDate, period, retrievedAt };
}

export function buildCompanyScorecard({ businessType, fundamentals, asOfToday = null, reportedFundamentals = null, allowProviderScore = false } = {}) {
  const metrics = SCORECARD_METRICS[businessType] || [];
  const today = isoDate(asOfToday) || new Date().toISOString().slice(0, 10);
  return metrics.map(([id, title, keys]) => {
    const key = keys.find((alias) => num(fundamentals?.[alias]) != null);
    const evidence = fundamentals?.metricEvidence?.[key];
    const period = isoDate(evidence?.period ?? fundamentals?.as_of_date);
    const source = text(evidence?.source ?? fundamentals?.source) || null;
    const loan = id === 'loanDepositGrowth' && fundamentals && text(fundamentals.source)
      ? num(fundamentals.loan_growth_pct)
      : null;
    const deposit = id === 'loanDepositGrowth' && fundamentals && text(fundamentals.source)
      ? num(fundamentals.deposit_growth_pct)
      : null;
    const value = id === 'loanDepositGrowth'
      ? (loan ?? deposit)
      : filingValue(fundamentals, keys);
    const niiGrowthPeriod = isoDate(fundamentals?.metricEvidence
      ? fundamentals.metricEvidence.nii_yoy_pct?.period
      : fundamentals?.as_of_date);
    const niiGrowth = id === 'nii' && niiGrowthPeriod === period ? num(fundamentals?.nii_yoy_pct) : null;
    const status = filingStatus(value, period, today);
    const available = status === 'ok';
    // Keep the verified scorecard strict. A separate live-only display may
    // score independently measured, fresh provider fields without inventing a filing date.
    if (!available && value == null && reportedFundamentals) {
      const observedKey = keys.find(alias => liveProviderObservation(reportedFundamentals, alias, asOfToday));
      const observation = liveProviderObservation(reportedFundamentals, observedKey, asOfToday);
      if (observation) {
        const provisionalScore = allowProviderScore && INDEPENDENT_OBSERVED_CHECKS.has(id)
          ? scoreCompanyMetric(id, observation.value) : null;
        const scored = provisionalScore != null;
        return {
          id, title, value: observation.value, period: observation.period, asOf: observation.observedDate,
          source: observation.source, status: scored ? 'ok' : 'missing', score: provisionalScore,
          hasData: true, tone: scored ? scoreLabel(provisionalScore).tone : 'mixed',
          evidenceBasis: 'provider_observation', provisional: scored,
          statusLabel: scored ? 'Provider-based score' : 'Provider observation — filing evidence needed',
          headlineValue: formatMetric(observation.value, id, businessType),
          plainMeaning: `${observation.source} · observed ${observation.observedDate}. Filing publication date is unavailable; ${scored ? 'provisional live score, excluded from filing-based trade sizing.' : 'shown for information, excluded from the quality score.'}`,
          exampleSentence: '',
        };
      }
    }
    const score = available ? scoreCompanyMetric(id, id === 'nii' ? niiGrowth : value, fundamentals) : null;
    const labeled = scoreLabel(score);
    const headlineValue = id === 'loanDepositGrowth' && value != null
      ? [
        loan != null ? `Loans ${loan}% YoY` : null,
        deposit != null ? `Deposits ${deposit}% YoY` : null,
      ].filter(Boolean).join(' · ')
      : formatMetric(value, id, businessType);
    return {
      id,
      title,
      value,
      period,
      asOf: period,
      source,
      sourceUrl: /^https:\/\//i.test(evidence?.sourceUrl ?? '') ? evidence.sourceUrl : null,
      comparisonSourceUrl: /^https:\/\//i.test(evidence?.comparisonSourceUrl ?? '') ? evidence.comparisonSourceUrl : null,
      calculation: evidence?.calculation || null,
      status,
      score,
      hasData: value != null,
      tone: score == null ? 'mixed' : labeled.tone,
      statusLabel: status === 'ok' ? 'Reported' : (status === 'stale' ? 'Stale' : 'Not available'),
      headlineValue: value != null && niiGrowth != null
        ? `${headlineValue} · ${niiGrowth > 0 ? '+' : ''}${niiGrowth}% YoY`
        : headlineValue,
      plainMeaning: value != null
        ? [period && `Period ended ${period}`, source, evidence?.calculation,
          id === 'nii' && niiGrowth == null && 'Year-over-year NII growth is needed to score this figure.']
          .filter(Boolean).join(' · ')
        : `${title} is not available from a sourced filing.`,
      exampleSentence: '',
    };
  });
}

function isLossMaker(fundamentals) {
  const pe = num(fundamentals?.pe);
  const eps = num(fundamentals?.eps_ttm);
  const income = num(fundamentals?.net_income);
  return (pe != null && pe <= 0) || (eps != null && eps <= 0) || (income != null && income <= 0);
}

function medianOf(values) {
  const nums = values.filter((value) => value != null && value > 0).sort((a, b) => a - b);
  if (nums.length < 3) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function peerMetric(fundamentals, keys, asOf) {
  const key = keys.find((candidate) => num(fundamentals[candidate]) != null);
  if (!key) return null;
  if (asOf) {
    const evidence = fundamentals.metricEvidence?.[key];
    const period = isoDate(evidence?.period);
    const published = isoDate(evidence?.publishedAt);
    if (!period || !published || period > published || published > asOf
      || daysBetween(period, asOf) > COMPANY_STALE_DAYS) return null;
  }
  return num(fundamentals[key]);
}

export function sameTypePeerMedians({ businessType, stock, peers = [] } = {}) {
  const self = String(stock?.symbol || '').toUpperCase();
  const asOf = isoDate(stock?.marketSession?.asOf);
  const pe = [];
  const pb = [];
  const pev = [];
  const tax=comparableTaxonomy(stock);
  const seen=new Set([stock?.isin, self].filter(Boolean));
  for (const peer of peers || []) {
    if (peer?.valuationOnly || peer?.relatedPeer || (stock?.peerClassification && (peer?.peerClassification?.industry !== stock.peerClassification.industry || (stock.peerClassification.industryCode && peer?.peerClassification?.industryCode !== stock.peerClassification.industryCode)))) continue;
    const symbol = String(peer?.symbol || '').toUpperCase();
    if ((symbol && seen.has(symbol)) || (peer?.isin && seen.has(peer.isin)) || (tax && !samePeerIndustry(stock,peer))) continue;
    if (businessTypeFromStock(peer) !== businessType) continue;
    const fundamentals = peer?.fundamentals;
    if (!text(fundamentals?.source)) continue;
    const peerPe = peerMetric(fundamentals, ['pe'], asOf);
    const peerPb = peerMetric(fundamentals, ['pb'], asOf);
    const peerPev = peerMetric(fundamentals, ['pev', 'p_ev', 'price_to_ev'], asOf);
    if ([peerPe,peerPb,peerPev].some(v=>v!=null && v>0)) { if(symbol)seen.add(symbol);if(peer?.isin)seen.add(peer.isin); }
    if (peerPe != null && peerPe > 0) pe.push(peerPe);
    if (peerPb != null && peerPb > 0) pb.push(peerPb);
    if (peerPev != null && peerPev > 0) pev.push(peerPev);
  }
  return {
    peerPeMedian: medianOf(pe),
    peerPbMedian: medianOf(pb),
    peerPevMedian: medianOf(pev),
  };
}

function withPeerMedians(fundamentals, medians) {
  if (!fundamentals) return fundamentals;
  return {
    ...fundamentals,
    peer_pe_median: num(fundamentals.peer_pe_median) ?? medians?.peerPeMedian ?? null,
    peer_pb_median: num(fundamentals.peer_pb_median) ?? medians?.peerPbMedian ?? null,
    peer_pev_median: num(fundamentals.peer_pev_median) ?? medians?.peerPevMedian ?? null,
  };
}

export function valuationView({ businessType, fundamentals } = {}) {
  const source = text(fundamentals?.source) || null;
  const pb = source ? num(fundamentals?.pb) : null;
  const roe = source ? num(fundamentals?.roe_pct) : null;
  const pe = source ? num(fundamentals?.pe) : null;
  const pev = source ? num(fundamentals?.pev ?? fundamentals?.p_ev ?? fundamentals?.price_to_ev) : null;
  const pbMedian = source ? num(fundamentals?.pb_median_5y) : null;
  const peMedian = source ? num(fundamentals?.pe_median_5y) : null;
  const pevMedian = source ? num(fundamentals?.pev_median_5y ?? fundamentals?.p_ev_median_5y) : null;
  const peerPb = source ? num(fundamentals?.peer_pb_median) : null;
  const peerPe = source ? num(fundamentals?.peer_pe_median) : null;
  const peerPev = source ? num(fundamentals?.peer_pev_median) : null;

  if (businessType === 'bank' || businessType === 'nbfc') {
    const bits = [];
    if (pb != null) bits.push(`P/B ${pb.toFixed(2)}`);
    if (roe != null) bits.push(`ROE ${roe.toFixed(1)}%`);
    const modelReference = !(pbMedian > 0) && !(peerPb > 0) ? bankPbModelReference(fundamentals) : null;
    return {
      method: 'pb_roe',
      usesPe: false,
      headlineValue: bits.length ? bits.join(' · ') : 'Not available',
      ownMedianNote: pbMedian != null
        ? `Own 5-year P/B median ${pbMedian.toFixed(2)}.`
        : 'Own 5-year median is not available.',
      peerNote: peerPb != null
        ? `Same-type peer P/B median ${peerPb.toFixed(2)}.`
        : 'Same-type peer comparison is not available.',
      modelNote: modelReference != null
        ? `ROE-based reference P/B ${modelReference.toFixed(2)} using 12% cost of equity and 6% long-run growth. Historical and peer medians are unavailable.`
        : null,
      status: bits.length ? 'ok' : 'missing',
    };
  }

  if (businessType === 'insurer') {
    return {
      method: 'pev',
      usesPe: false,
      headlineValue: pev != null ? `P/EV ${pev.toFixed(2)}` : 'Not available',
      ownMedianNote: pevMedian != null
        ? `Own 5-year P/EV median ${pevMedian.toFixed(2)}.`
        : 'Own 5-year median is not available.',
      peerNote: peerPev != null
        ? `Same-type peer P/EV median ${peerPev.toFixed(2)}.`
        : 'Same-type peer comparison is not available.',
      status: pev != null ? 'ok' : 'missing',
    };
  }

  const loss = isLossMaker(fundamentals);
  const bits = [];
  if (!loss && pe != null) bits.push(`P/E ${pe.toFixed(1)}`);
  if (pb != null) bits.push(`P/B ${pb.toFixed(2)}`);
  return {
    method: loss ? 'no_pe' : 'pe',
    usesPe: !loss && pe != null,
    headlineValue: bits.length ? bits.join(' · ') : 'Not available',
    ownMedianNote: !loss && peMedian != null
      ? `Own 5-year P/E median ${peMedian.toFixed(1)}.`
      : 'Own 5-year median is not available.',
    peerNote: !loss && peerPe != null
      ? `Same-type peer P/E median ${peerPe.toFixed(1)}.`
      : 'Same-type peer comparison is not available.',
    status: bits.length ? 'ok' : 'missing',
  };
}

export function valuationCheck(businessType, fundamentals, asOfToday = null, comparison = null) {
  if (businessType === 'unknown' || businessType === 'fund_or_trust') return null;
  const merged = withPeerMedians(fundamentals, comparison);
  const view = valuationView({ businessType, fundamentals: merged });
  const bookEvidence = fundamentals?.pb_price_session ? fundamentals.metricEvidence?.book_value_per_share : null;
  const period = isoDate(bookEvidence?.period ?? fundamentals?.as_of_date);
  const today = isoDate(asOfToday) || new Date().toISOString().slice(0, 10);
  const stale = view.status === 'ok' && filingStatus(1, period, today) === 'stale';
  const sourced = view.status === 'ok' && !stale;
  const score = sourced ? scoreValuationForType(businessType, merged) : null;
  const labeled = scoreLabel(score);
  return {
    id: 'valuation',
    title: 'Price Versus Business Value',
    score,
    hasData: view.status === 'ok',
    status: stale ? 'stale' : view.status,
    tone: score == null ? 'mixed' : labeled.tone,
    statusLabel: stale ? 'Stale' : (view.status === 'ok' ? (bookEvidence ? 'Price and filing' : 'From filings') : 'Not available'),
    headlineValue: view.headlineValue,
    plainMeaning: [bookEvidence && `Price from ${fundamentals.pb_price_session} divided by filed book value of ₹${fundamentals.book_value_per_share} per share.`,
      view.modelNote ?? `${view.ownMedianNote} ${view.peerNote}`].filter(Boolean).join(' '),
    exampleSentence: '',
    valuation: view,
    period,
    asOf: period,
    source: text(bookEvidence?.source ?? fundamentals?.source) || null,
    sourceUrl: /^https:\/\//i.test(bookEvidence?.sourceUrl ?? '') ? bookEvidence.sourceUrl : null,
  };
}

export function pledgeApplies(fundamentals) {
  const holding = num(fundamentals?.promoter_holding_pct);
  return holding != null && holding > 0;
}

export function applyBusinessScorecard(checks, {
  businessType,
  fundamentals,
  asOfToday = null,
  stock = null,
  peers = [],
  reportedFundamentals = null,
  allowProviderScore = false,
} = {}) {
  const kept = (checks || []).filter((check) => !COMPANY_CHECK_IDS.has(check?.id) && check?.id !== 'buyability' && check?.id !== 'peerRank');
  const scorecard = buildCompanyScorecard({ businessType, fundamentals, asOfToday, reportedFundamentals, allowProviderScore });
  const comparison = sameTypePeerMedians({ businessType, stock, peers });
  const valuation = valuationCheck(businessType, fundamentals, asOfToday, comparison);
  const ownership = (checks || []).find((check) => check?.id === 'ownership');
  const next = [...kept, ...scorecard];
  if (valuation) {
    const bookBased = ['bank', 'nbfc'].includes(businessType);
    const keys = bookBased ? ['pb'] : businessType === 'insurer' ? ['pev', 'p_ev', 'price_to_ev'] : ['pe', 'pb'];
    const observations = reportedFundamentals && !valuation.hasData
      ? keys.map(key => ({ key, observation: liveProviderObservation(reportedFundamentals, key, asOfToday) }))
          .filter(row => row.observation && row.observation.value > 0)
      : [];
    if (observations.length) {
      const values = observations.map(({ key, observation }) => `${key === 'pb' ? 'P/B' : key === 'pe' ? 'P/E' : 'P/EV'} ${observation.value.toFixed(2)}x`);
      next.push({ ...valuation, hasData: true, status: 'missing', evidenceBasis: 'provider_observation',
        statusLabel: 'Provider observation — filing evidence needed', headlineValue: values.join(' · '),
        plainMeaning: `${observations.map(({ observation }) => observation.source + ' · observed ' + observation.observedDate).join('; ')}. Comparable valuation reference or filing evidence is unavailable; no valuation score is estimated.`,
      });
    } else next.push(valuation);
  }
  if (
    ownership
    && pledgeApplies(fundamentals)
    && text(fundamentals?.source)
    && businessType !== 'unknown'
    && businessType !== 'fund_or_trust'
  ) {
    const period = isoDate(fundamentals?.as_of_date);
    const today = isoDate(asOfToday) || new Date().toISOString().slice(0, 10);
    const stale = filingStatus(1, period, today) === 'stale';
    next.push(stale
      ? { ...ownership, score: null, status: 'stale', statusLabel: 'Stale', tone: 'mixed' }
      : { ...ownership, status: ownership.hasData === false ? 'missing' : 'ok' });
  }
  return next;
}

export function businessTypeFromStock(stock) {
  const classifiedModel=stock?.peerClassification?.model;
  if (stock?.isin && stock.peerClassification?.sourceUrl && TYPES.has(classifiedModel)) return classifiedModel;
  const fundamentals = stock?.fundamentals || {};
  const known = value => value != null && !['','unknown','nse/bse','n/a','na','indian stocks','unclassified','other','-'].includes(text(value).toLowerCase());
  const pick = (...values) => values.find(known);
  if (fundamentals.nnpa_pct != null && fundamentals.casa_pct != null && fundamentals.cet1_pct != null) return 'bank';
  const classified = getBusinessType({
    symbol: stock?.symbol,
    sector: pick(stock?.peerClassification?.industryCode ? stock.peerClassification.group : null, stock?.masterSector, fundamentals.sector, stock?.sector),
    industry: pick(stock?.peerClassification?.industryCode ? stock.peerClassification.industry : null, stock?.masterIndustry, fundamentals.industry, stock?.industry),
    name: fundamentals.company_name || stock?.name || stock?.companyName,
  });
  return classified;
}
