import { percentText, rupeeWhole } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

/**
 * Proxy quality until a real thesis / valuation score is wired into the Summary.
 * Weak: deep loss, broken thesis, failed quality gate, or negative news.
 * Strong: in profit and none of those. Unknown: no return to read.
 */
export function holdingQuality(row, { news = [], theses = {}, qualityFlags = {} } = {}) {
  const symbol = String(row?.symbol || '').toUpperCase();
  const thesis = theses[symbol] ?? theses[row?.symbol];
  const flagged = qualityFlags[symbol] ?? qualityFlags[row?.symbol];
  const negative = (news || []).some((item) => (
    item?.negative && String(item.symbol || '').toUpperCase() === symbol
  ));
  const deep = row?.returnPct != null && row.returnPct <= -T.DEEP_LOSS;
  const weak = deep
    || thesis === 'broken'
    || flagged === true
    || flagged === 'fail'
    || negative;
  if (weak) return 'weak';
  if (row?.returnPct == null) return 'unknown';
  if (row.returnPct > 0) return 'strong';
  return 'unknown';
}

function scoredRows(measured) {
  return (measured?.rows || []).filter((row) => row.inScore !== false);
}

function oversizedAt(rows, cap) {
  return rows.filter((row) => row.weight > cap);
}

/**
 * Why the book looks concentrated, before picking a fix.
 * thin-book → diversify. weak-oversized → trim. strong-overgrown → pause, trim only past the hard cap.
 */
export function diagnoseConcentration(measured, extras = {}) {
  const rows = scoredRows(measured);
  const soft = oversizedAt(rows, T.SINGLE_STOCK_OK);
  if (!soft.length) {
    return {
      cause: 'ok',
      thin: false,
      symbols: [],
      weak: [],
      strong: [],
      unknown: [],
      hard: [],
      soft,
    };
  }
  const tagged = soft.map((row) => ({
    ...row,
    quality: holdingQuality(row, extras),
  }));
  const weak = tagged.filter((row) => row.quality === 'weak');
  const strong = tagged.filter((row) => row.quality === 'strong');
  const unknown = tagged.filter((row) => row.quality === 'unknown');
  const hard = tagged.filter((row) => row.weight > T.SINGLE_STOCK_HARD);
  const thin = rows.length < T.THIN_BOOK_NAMES;
  let cause = 'strong-overgrown';
  if (thin) cause = 'thin-book';
  else if (weak.length) cause = 'weak-oversized';
  else if (hard.length) cause = 'strong-overgrown';
  return {
    cause,
    thin,
    symbols: tagged.map((row) => row.symbol),
    weak,
    strong,
    unknown,
    hard,
    soft: tagged,
    holdings: rows.length,
  };
}

/** Dilution maths: money and equal-weight names to bring the largest holding to the soft cap. */
export function gapToCap(measured, cap = T.SINGLE_STOCK_OK) {
  const rows = scoredRows(measured);
  const lead = rows[0];
  if (!lead || !(measured.holdingsValue > 0) || lead.weight <= cap) {
    return { newMoney: 0, names: 0, lead: lead?.symbol || '', weight: lead?.weight ?? null };
  }
  const targetTotal = lead.value / cap;
  const newMoney = Math.max(0, targetTotal - measured.holdingsValue);
  const unit = T.MOVE_NEW_POSITION_WEIGHT * Math.max(measured.holdingsValue, targetTotal);
  const names = unit > 0 ? Math.max(1, Math.ceil(newMoney / unit)) : 0;
  return {
    newMoney,
    names,
    lead: lead.symbol,
    weight: lead.weight,
    afterWeight: lead.value / targetTotal,
  };
}

/**
 * Tax on a trim. Lot dates are not on file, so this is an illustrative LTCG band with the
 * ₹1.25L exemption, and an STCG upper bound at 20%. Confirm rates against the contract note.
 */
export function estimateTrimTax(row, trimValue) {
  if (!(trimValue > 0) || !(row?.value > 0)) {
    return { gain: 0, ltcg: 0, stcg: 0, note: 'No trim size to tax.' };
  }
  const fraction = Math.min(1, trimValue / row.value);
  const cost = row.invested != null ? row.invested * fraction : null;
  const gain = cost == null ? null : Math.max(0, trimValue - cost);
  if (gain == null) {
    return {
      gain: null,
      ltcg: null,
      stcg: null,
      note: 'Average price only. Lot-level tax needs the contract note.',
    };
  }
  const taxableLtcg = Math.max(0, gain - T.EQUITY_LTCG_EXEMPTION);
  return {
    gain,
    ltcg: taxableLtcg * T.EQUITY_LTCG_RATE,
    stcg: gain * T.EQUITY_STCG_RATE,
    note: 'Listed equity after 23 Jul 2024: LTCG 12.5% above ₹1.25L, STCG 20%. Lot age is unknown here.',
  };
}

function trimFriction(row) {
  const total = row.weight > 0 ? row.value / row.weight : 0;
  const sized = total > 0 ? Math.max(0, row.value - T.SINGLE_STOCK_OK * total) : 0;
  const tax = estimateTrimTax(row, sized);
  const taxCost = tax.ltcg == null ? (sized * T.EQUITY_LTCG_RATE) : tax.ltcg;
  const quality = holdingQuality(row);
  const qualityLoss = quality === 'strong' ? 40 : quality === 'unknown' ? 15 : 5;
  return taxCost + qualityLoss * 1000 + (T.EFFORT_WEIGHT.low || 1) * 1000;
}

function frictionOf(kind, diagnosis, measured) {
  if (kind === 'diversify') return (T.EFFORT_WEIGHT.med || 2) * 1000;
  if (kind === 'pause') return 1;
  if (kind === 'trim') {
    const targets = diagnosis.cause === 'weak-oversized' ? diagnosis.weak : diagnosis.hard;
    if (!targets.length) return Number.POSITIVE_INFINITY;
    return targets.reduce((sum, row) => sum + trimFriction(row), 0);
  }
  return Number.POSITIVE_INFINITY;
}

/**
 * Feasible levers for this book. Ranking is score gain ÷ friction.
 * Trimming a strong name under the hard cap is never offered as the top lever.
 */
export function leverOptions(measured, { news = [], scoreDelta = {}, theses, qualityFlags } = {}) {
  if (!T.QUALITY_AWARE_LEVER || !measured?.holdings) return [];
  const diagnosis = diagnoseConcentration(measured, { news, theses, qualityFlags });
  const gap = gapToCap(measured);
  const options = [];
  if (diagnosis.cause === 'thin-book') {
    options.push({
      id: 'diversify-thin-book',
      kind: 'diversify',
      control: 'you',
      effort: 'med',
      cause: diagnosis.cause,
      symbols: diagnosis.symbols,
      scoreGain: scoreDelta['diversify-thin-book'] ?? scoreDelta['add-sectors'] ?? 0,
      friction: frictionOf('diversify', diagnosis, measured),
      gap,
      diagnosis,
    });
  }
  if (diagnosis.cause === 'weak-oversized' || (diagnosis.cause === 'strong-overgrown' && diagnosis.hard.length)) {
    const symbols = (diagnosis.cause === 'weak-oversized' ? diagnosis.weak : diagnosis.hard).map((row) => row.symbol);
    options.push({
      id: 'trim-oversized',
      kind: 'trim',
      control: 'you',
      effort: 'low',
      cause: diagnosis.cause,
      symbols,
      scoreGain: scoreDelta['trim-oversized'] ?? 0,
      friction: frictionOf('trim', diagnosis, measured),
      gap,
      diagnosis,
    });
  }
  if (diagnosis.cause === 'strong-overgrown' && !diagnosis.hard.length) {
    options.push({
      id: 'pause-adding',
      kind: 'pause',
      control: 'you',
      effort: 'low',
      cause: diagnosis.cause,
      symbols: diagnosis.symbols,
      scoreGain: 0,
      friction: frictionOf('pause', diagnosis, measured),
      gap,
      diagnosis,
    });
  }
  return options
    .map((option) => ({
      ...option,
      priority: option.friction > 0 ? option.scoreGain / option.friction : 0,
    }))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
}

function namesList(symbols) {
  return (symbols || []).filter((symbol) => symbol && !String(symbol).startsWith('NEW:')).join(', ');
}

/** Headline path for a score under Good. Prefers diagnosis over a raw trim step. */
export function biggestLeverText(measured, { news = [], scoreDelta = {}, theses, qualityFlags } = {}) {
  if (!T.QUALITY_AWARE_LEVER) return '';
  const options = leverOptions(measured, { news, scoreDelta, theses, qualityFlags });
  const top = options[0];
  if (!top) return '';
  const gap = top.gap || gapToCap(measured);
  const gapLine = gap.newMoney > 0
    ? ` About ${rupeeWhole(gap.newMoney)} of new money, or ${gap.names} more ${gap.names === 1 ? 'holding' : 'holdings'}.`
    : '';
  if (top.kind === 'diversify') {
    return `Your book has ${top.diagnosis.holdings} stocks, so ${namesList(top.symbols)} carry large weights. Adding ${gap.names || 'more'} positions, or directing new money to other holdings, brings them toward 7% without selling.${gapLine}`;
  }
  if (top.kind === 'pause') {
    const lead = namesList(top.symbols);
    return `${lead} ${top.symbols.length === 1 ? 'is' : 'are'} above your 7% cap but ${top.symbols.length === 1 ? 'looks' : 'look'} strong. Pause adding to ${top.symbols.length === 1 ? 'it' : 'them'}; no need to sell.${gapLine}`;
  }
  if (top.kind === 'trim') {
    const rows = top.diagnosis.cause === 'weak-oversized' ? top.diagnosis.weak : top.diagnosis.hard;
    const lead = rows[0];
    const weight = lead ? percentText(lead.weight) : '';
    const name = lead?.symbol || namesList(top.symbols);
    if (top.diagnosis.cause === 'weak-oversized') {
      return `${name} is ${weight} of the book and its thesis looks weak. Consider trimming toward 7%. Review tax on each lot first.`;
    }
    return `${name} is ${weight} of the book, above the 15% hard line. Consider trimming toward 7%. Review tax on each lot first.`;
  }
  return '';
}
