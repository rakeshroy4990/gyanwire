import { BUSINESS_TYPE_OVERRIDES } from './deepAnalysisBusinessOverrides.js';
import { scoreCompanyMetric, scoreValuationForType } from './deepAnalysisMetricScore.js';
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
  if (value == null || value === '') return null;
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
  if (/\b(computer age management|depository|registrar)\b/.test(nameBlob)) return 'market_services';

  const classified = classifyOperatingBusiness(typeBlob && typeBlob !== 'nse/bse' ? typeBlob : nameBlob, sector, industry);
  if (classified) return classified;
  if (isGeneralOperatingBusiness(typeBlob && typeBlob !== 'nse/bse' ? typeBlob : nameBlob, sector, industry)) {
    return 'general';
  }
  return 'unknown';
}

function isGeneralOperatingBusiness(blob, sector, industry) {
  if (!blob) return false;
  if (/\b(pharma|pharmaceutical|drug manufacturer|drugs?|chemicals?|automobile|auto parts|auto manufacturers|auto & truck|consumer|retail|household|packaged foods|beverages|apparel)\b/.test(blob)) {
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
  if (/\b(capital markets|stock exchanges|financial data|depository|registrar|computer age management)\b/.test(blob)) {
    return 'market_services';
  }
  if (/\b(software|information technology|it services)\b/.test(blob) || /^it$/.test(text(sector).toLowerCase())) {
    return 'it_software';
  }
  if (/\b(aerospace|defen[cs]e|shipbuilding)\b/.test(blob)) return 'order_driven';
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

function formatMetric(value) {
  if (value == null) return 'Not available';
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

export function buildCompanyScorecard({ businessType, fundamentals, asOfToday = null } = {}) {
  const metrics = SCORECARD_METRICS[businessType] || [];
  const period = isoDate(fundamentals?.as_of_date);
  const source = text(fundamentals?.source) || null;
  const today = isoDate(asOfToday) || new Date().toISOString().slice(0, 10);
  return metrics.map(([id, title, keys]) => {
    const loan = id === 'loanDepositGrowth' && fundamentals && text(fundamentals.source)
      ? num(fundamentals.loan_growth_pct)
      : null;
    const deposit = id === 'loanDepositGrowth' && fundamentals && text(fundamentals.source)
      ? num(fundamentals.deposit_growth_pct)
      : null;
    const value = id === 'loanDepositGrowth'
      ? (loan ?? deposit)
      : filingValue(fundamentals, keys);
    const status = filingStatus(value, period, today);
    const available = status === 'ok';
    const score = available ? scoreCompanyMetric(id, value, fundamentals) : null;
    const labeled = scoreLabel(score);
    const headlineValue = id === 'loanDepositGrowth' && value != null
      ? [
        loan != null ? `Loans ${loan}` : null,
        deposit != null ? `Deposits ${deposit}` : null,
      ].filter(Boolean).join(' · ')
      : formatMetric(value);
    return {
      id,
      title,
      value,
      period,
      asOf: period,
      source,
      status,
      score,
      hasData: value != null,
      tone: score == null ? 'mixed' : labeled.tone,
      statusLabel: status === 'ok' ? 'From filings' : (status === 'stale' ? 'Stale' : 'Not available'),
      headlineValue: value == null ? 'Not available' : headlineValue,
      plainMeaning: value != null
        ? `${title} is ${headlineValue}${period ? ` for the period ending ${period}` : ''}${source ? `, source ${source}` : ''}.`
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

export function sameTypePeerMedians({ businessType, stock, peers = [] } = {}) {
  const self = String(stock?.symbol || '').toUpperCase();
  const pe = [];
  const pb = [];
  const pev = [];
  for (const peer of peers || []) {
    const symbol = String(peer?.symbol || '').toUpperCase();
    if (self && symbol && self === symbol) continue;
    if (businessTypeFromStock(peer) !== businessType) continue;
    const fundamentals = peer?.fundamentals;
    if (!text(fundamentals?.source)) continue;
    const peerPe = num(fundamentals.pe);
    const peerPb = num(fundamentals.pb);
    const peerPev = num(fundamentals.pev ?? fundamentals.p_ev ?? fundamentals.price_to_ev);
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
  const period = isoDate(fundamentals?.as_of_date);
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
    statusLabel: stale ? 'Stale' : (view.status === 'ok' ? 'From filings' : 'Not available'),
    headlineValue: view.headlineValue,
    plainMeaning: `${view.ownMedianNote} ${view.peerNote}`,
    exampleSentence: '',
    valuation: view,
    period,
    asOf: period,
    source: text(fundamentals?.source) || null,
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
} = {}) {
  const kept = (checks || []).filter((check) => !COMPANY_CHECK_IDS.has(check?.id) && check?.id !== 'buyability' && check?.id !== 'peerRank');
  const scorecard = buildCompanyScorecard({ businessType, fundamentals, asOfToday });
  const comparison = sameTypePeerMedians({ businessType, stock, peers });
  const valuation = valuationCheck(businessType, fundamentals, asOfToday, comparison);
  const ownership = (checks || []).find((check) => check?.id === 'ownership');
  const next = [...kept, ...scorecard];
  if (valuation) next.push(valuation);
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
  const fundamentals = stock?.fundamentals || {};
  return getBusinessType({
    symbol: stock?.symbol,
    sector: fundamentals.sector || stock?.sector,
    industry: fundamentals.industry || stock?.industry,
    name: fundamentals.company_name || stock?.name || stock?.companyName,
  });
}
