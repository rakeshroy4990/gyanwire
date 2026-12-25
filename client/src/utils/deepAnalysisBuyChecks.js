/** Buy-strategy health checks used by the Stock Plan Overall rating. */

export const OVERALL_RATING_WEIGHTS = {
  growth: 0.14,
  trend: 0.14,
  safety: 0.10,
  reward: 0.08,
  timing: 0.08,
  recentGrowth: 0.10,
  profitability: 0.10,
  orderBook: 0.06,
  financialHealth: 0.10,
  peerRank: 0.08,
  valuation: 0.18,
  earningsQuality: 0.14,
  balanceSheet: 0.10,
  ownership: 0.06,
  buyability: 0.06,
};

function num(value, fallback = null) {
  if (value == null || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toneFor(score, hasData) {
  if (!hasData || score == null) return 'mixed';
  if (score >= 68) return 'good';
  if (score >= 45) return 'mixed';
  return 'caution';
}

function avgScore(parts) {
  if (!parts.length) return null;
  return Math.round(parts.reduce((sum, n) => sum + n, 0) / parts.length);
}

function card({ id, title, score, headlineValue, plainMeaning, exampleSentence = '', missingStatus, missingHeadline, missingMeaning }) {
  const hasData = score != null;
  return {
    id,
    title,
    score: hasData ? score : null,
    tone: toneFor(score, hasData),
    statusLabel: hasData
      ? (score >= 68 ? 'Supports a buy' : (score >= 45 ? 'Needs a closer look' : 'Warning for a buy'))
      : missingStatus,
    headlineValue: hasData ? headlineValue : missingHeadline,
    plainMeaning: hasData ? plainMeaning : missingMeaning,
    exampleSentence: hasData ? exampleSentence : '',
    hasData,
  };
}

export function isFinancialSector(sector) {
  return /bank|nbfc|insurance|finance|amc|financial/i.test(String(sector || ''));
}

export function isBank(sector, industry) {
  return /bank/i.test(`${sector || ''} ${industry || ''}`);
}

export function skipBalanceSheetLiquidity(sector, industry) {
  return isFinancialSector(sector) || isFinancialSector(industry) || isBank(sector, industry);
}

function rawPbScore(pb) {
  if (pb == null || pb <= 0) return null;
  if (pb <= 1.5) return 82;
  if (pb <= 2.2) return 64;
  if (pb <= 2.8) return 44;
  return 26;
}

function peScore(pe, sectorPeMedian) {
  if (pe == null) return null;
  if (pe <= 0) return 18;
  if (sectorPeMedian != null && sectorPeMedian > 0) {
    const ratio = pe / sectorPeMedian;
    if (ratio <= 0.9) return 86;
    if (ratio <= 1.15) return 68;
    if (ratio <= 1.4) return 46;
    return 28;
  }
  if (pe <= 18) return 82;
  if (pe <= 28) return 64;
  if (pe <= 40) return 44;
  return 26;
}

function pegScore(peg) {
  if (peg == null || peg <= 0) return null;
  if (peg <= 1) return 84;
  if (peg <= 1.5) return 66;
  if (peg <= 2.5) return 46;
  return 28;
}

function evScore(ev) {
  if (ev == null || ev <= 0) return null;
  if (ev <= 12) return 80;
  if (ev <= 18) return 62;
  if (ev <= 25) return 44;
  return 28;
}

function justifiedPbScore(pb, roePct) {
  if (pb == null || pb <= 0 || roePct == null) return null;
  let justified = (roePct / 100 - 0.06) / (0.12 - 0.06);
  justified = Math.max(0.4, justified);
  const ratio = pb / justified;
  if (ratio <= 1) return 88;
  if (ratio <= 1.3) return 70;
  if (ratio <= 1.8) return 48;
  return 28;
}

function buildValuationCheck(stock, fundamentals, financial) {
  const pe = num(fundamentals?.pe);
  const pb = num(fundamentals?.pb);
  const peg = num(fundamentals?.peg);
  const ev = num(fundamentals?.ev_ebitda);
  const roe = num(fundamentals?.roe_pct);
  const sectorPe = num(fundamentals?.sector_pe_median);
  const parts = [];
  if (financial) {
    const justified = justifiedPbScore(pb, roe);
    if (justified != null) parts.push(justified);
    else {
      const raw = rawPbScore(pb);
      if (raw != null) parts.push(raw);
    }
    const pePart = peScore(pe, sectorPe);
    if (pePart != null) parts.push(pePart);
  } else {
    const pePart = peScore(pe, sectorPe);
    if (pePart != null) parts.push(pePart);
    const pegPart = pegScore(peg);
    if (pegPart != null) parts.push(pegPart);
    const evPart = evScore(ev);
    if (evPart != null) parts.push(evPart);
    const raw = rawPbScore(pb);
    if (raw != null) parts.push(raw);
  }
  const score = avgScore(parts);
  const bits = [];
  if (pe != null) bits.push(`P/E ${pe.toFixed(1)}`);
  if (pb != null) bits.push(`P/B ${pb.toFixed(2)}`);
  return card({
    id: 'valuation',
    title: 'Price Versus Business Value',
    score,
    headlineValue: bits.join(' · ') || 'Valuation multiples available',
    plainMeaning: score != null && score >= 68
      ? 'Today’s price looks reasonable compared with the company’s earnings or book value.'
      : (score != null && score >= 45
        ? 'The price is neither clearly cheap nor clearly stretched. Size any buy carefully.'
        : 'The stock looks expensive versus earnings or book value, so a high growth story alone is not enough to buy.'),
    missingStatus: 'Valuation not published',
    missingHeadline: 'Check price versus earnings and book value',
    missingMeaning: 'Price-to-earnings and price-to-book figures were not published, so this rating cannot treat the stock as a confirmed buy.',
  });
}

function interestScore(value) {
  if (value == null) return null;
  if (value >= 3) return 86;
  if (value >= 2) return 58;
  return 28;
}

function cfoScore(cfoToPat, pat) {
  if (pat == null) return null;
  if (pat <= 0) return 22;
  if (cfoToPat == null) return null;
  if (cfoToPat >= 0.8) return 84;
  if (cfoToPat >= 0.5) return 56;
  return 30;
}

function otherIncomeScore(otherIncome, pbt, pat) {
  if (otherIncome == null) return null;
  const base = pbt != null && pbt !== 0 ? Math.abs(pbt) : (pat != null && pat !== 0 ? Math.abs(pat) : null);
  if (base == null) return null;
  const ratio = otherIncome / base;
  if (ratio <= 0.15) return 82;
  if (ratio <= 0.3) return 54;
  return 28;
}

function buildEarningsQualityCheck(fundamentals, financial) {
  const parts = [];
  const icr = interestScore(num(fundamentals?.interest_coverage));
  if (icr != null) parts.push(icr);
  const cfo = cfoScore(num(fundamentals?.cfo_to_pat), num(fundamentals?.net_income));
  if (cfo != null) parts.push(cfo);
  const other = otherIncomeScore(
    num(fundamentals?.other_income),
    num(fundamentals?.profit_before_tax),
    num(fundamentals?.net_income),
  );
  if (other != null) parts.push(other);
  const salesYoY = num(fundamentals?.revenue_yoy_pct);
  const profitYoY = num(fundamentals?.earnings_yoy_pct);
  if (salesYoY != null && profitYoY != null) {
    parts.push(profitYoY < salesYoY - 15 ? 36 : 78);
  }
  const lossYears = num(fundamentals?.loss_years_5y);
  if (lossYears != null) {
    parts.push(lossYears <= 0 ? 86 : (lossYears === 1 ? 50 : 24));
  }
  if (financial) {
    const roa = num(fundamentals?.roa_pct);
    if (roa != null) parts.push(roa >= 1 ? 84 : (roa >= 0.7 ? 56 : 28));
    const gnpa = num(fundamentals?.gnpa);
    if (gnpa != null) parts.push(gnpa <= 3 ? 84 : (gnpa <= 5 ? 52 : 26));
    const nim = num(fundamentals?.nim);
    if (nim != null) parts.push(nim >= 3 ? 82 : (nim >= 2 ? 54 : 28));
  }
  const score = avgScore(parts);
  const coverBit = icr != null ? 'interest cover, ' : '';
  const plainMeaning = score == null
    ? ''
    : (score >= 68
      ? `Profits look backed by cash${icr != null ? ', interest cover,' : ''} and clean income rather than one-off items.`
      : (score >= 45
        ? `Some earnings-quality signs need a closer look, such as ${coverBit}cash conversion, and other income.`
        : `One or more earnings-quality signs are weak, such as ${icr != null ? 'thin interest cover, ' : ''}weak cash conversion, and heavy other income.`));
  return card({
    id: 'earningsQuality',
    title: 'Earnings Quality',
    score,
    headlineValue: score != null ? `${score} / 100 earnings quality` : 'Earnings quality unavailable',
    plainMeaning,
    missingStatus: 'Earnings quality not published',
    missingHeadline: 'Check cash profits and interest cover',
    missingMeaning: 'Cash-flow, interest-cover, and other-income figures were not published for this stock.',
  });
}

function buildBalanceSheetCheck(fundamentals, sector) {
  const industry = fundamentals?.industry;
  const skipLiquidity = skipBalanceSheetLiquidity(sector, industry);
  const parts = [];
  if (!skipLiquidity) {
    const current = num(fundamentals?.current_ratio);
    if (current != null) parts.push(current >= 1.5 ? 84 : (current >= 1 ? 58 : 28));
    const quick = num(fundamentals?.quick_ratio);
    if (quick != null) parts.push(quick >= 1 ? 82 : (quick >= 0.7 ? 56 : 30));
    const days = num(fundamentals?.working_capital_days);
    const prior = num(fundamentals?.working_capital_days_prior);
    if (days != null && prior != null) {
      const rose = days - prior > 20 || (prior > 0 && (days - prior) / prior > 0.4);
      parts.push(rose ? 32 : 78);
    } else if (days != null) {
      parts.push(days <= 90 ? 70 : 48);
    }
  }
  const contingent = num(fundamentals?.contingent_liabilities);
  const netWorth = num(fundamentals?.net_worth);
  if (contingent != null && netWorth != null && netWorth > 0) {
    const ratio = contingent / netWorth;
    parts.push(ratio <= 0.5 ? 82 : (ratio <= 1.5 ? 52 : 26));
  }
  if (fundamentals && Object.prototype.hasOwnProperty.call(fundamentals, 'capitalized_interest_flag')
      && fundamentals.capitalized_interest_flag != null && fundamentals.capitalized_interest_flag !== '') {
    parts.push(fundamentals.capitalized_interest_flag === true || fundamentals.capitalized_interest_flag === 'true' ? 36 : 80);
  }
  const score = avgScore(parts);
  const bank = isBank(sector, industry) || skipLiquidity;
  const hasHiddenLiabilities = contingent != null && netWorth != null && netWorth > 0;
  const plainMeaning = score == null
    ? ''
    : (score >= 68
      ? (hasHiddenLiabilities
        ? 'Short-term cash cover and hidden liabilities look manageable.'
        : 'Short-term cash cover looks comfortable. Contingent liabilities were not published for this stock.')
      : 'Working-capital stretch, weak short-term cover, or large hidden liabilities make a fresh buy riskier.');
  return card({
    id: 'balanceSheet',
    title: 'Cash Cycle & Hidden Liabilities',
    score,
    headlineValue: score != null ? `${score} / 100 balance-sheet extras` : 'Balance-sheet extras unavailable',
    plainMeaning,
    missingStatus: bank
      ? 'Cash-cycle ratios skipped'
      : 'Balance-sheet extras not published',
    missingHeadline: bank
      ? 'Check hidden liabilities'
      : 'Check working capital and hidden liabilities',
    missingMeaning: bank
      ? 'Current ratio, quick ratio, and working-capital days are skipped for financial companies. Contingent-liability and capitalized-interest figures were not published for this stock.'
      : 'Current ratio, quick ratio, working-capital days, contingent liabilities, and capitalized interest were not published for this stock.',
  });
}

function buildOwnershipCheck(fundamentals) {
  const parts = [];
  const pledge = num(fundamentals?.promoter_pledge_pct);
  if (pledge != null) parts.push(pledge <= 10 ? 84 : (pledge <= 25 ? 48 : 18));
  const change = num(fundamentals?.promoter_holding_change_1y);
  if (change != null) parts.push(change >= -2 ? 80 : 40);
  const score = avgScore(parts);
  return card({
    id: 'ownership',
    title: 'Founders’ Pledge & Stake Change',
    score,
    headlineValue: score != null ? `${score} / 100 ownership extras` : 'Pledge figures unavailable',
    plainMeaning: score != null && score >= 68
      ? (pledge != null && change != null
        ? 'Founders have not pledged a large slice of shares, and their stake has not dropped sharply.'
        : (pledge != null
          ? 'Founders have not pledged a large slice of shares.'
          : 'The founders’ stake has not dropped sharply over the last year.'))
      : (pledge != null && change != null
        ? 'A high pledge or a falling founders’ stake is a warning before putting in fresh money.'
        : (pledge != null
          ? 'A high founders’ pledge is a warning before putting in fresh money.'
          : 'A falling founders’ stake is a warning before putting in fresh money.')),
    missingStatus: 'Pledge figures not published',
    missingHeadline: 'Check pledged shares',
    missingMeaning: 'Pledged-share and one-year stake-change figures were not published for this stock.',
  });
}

function buildBuyabilityCheck(stock, fundamentals, currentPrice, recent) {
  const parts = [];
  const adv = num(stock?.adv20_inr);
  if (adv != null && adv > 0) {
    const cr = adv / 1e7;
    parts.push(cr >= 5 ? 84 : (cr >= 1 ? 62 : 36));
  }
  const high = num(recent?.high52w);
  const rsi = num(stock?.rsi14);
  if (high != null && high > 0 && currentPrice > 0) {
    const nearHigh = currentPrice >= high * 0.97;
    parts.push(nearHigh && rsi != null && rsi >= 62 ? 44 : 76);
  }
  if (stock?.drawdownRecovered === true) parts.push(80);
  else if (stock?.drawdownRecovered === false) parts.push(42);
  const div = num(fundamentals?.dividend_yield_pct);
  if (div != null) parts.push(div >= 1.5 ? 78 : (div > 0 ? 64 : 52));
  const score = avgScore(parts);
  return card({
    id: 'buyability',
    title: 'Ease of Buying Today',
    score,
    headlineValue: score != null ? `${score} / 100 buyability` : 'Buyability unavailable',
    plainMeaning: score != null && score >= 68
      ? 'The shares trade freely enough, and the price is not stretched into a hot 1-year high.'
      : 'Thin trading, a hot run-up, or an unrecovered fall means any buy should be smaller and slower.',
    missingStatus: 'Buyability figures not published',
    missingHeadline: 'Check trading volume and 1-year high',
    missingMeaning: 'Trading volume and 1-year-high figures were not published for this stock.',
  });
}

export function buildBuyStrategyChecks({ stock, currentPrice, recent }) {
  const fundamentals = stock?.fundamentals || null;
  const sector = fundamentals?.sector || stock?.sector;
  const financial = isFinancialSector(sector) || fundamentals?.isFinancial === true;
  return [
    buildValuationCheck(stock, fundamentals, financial),
    buildEarningsQualityCheck(fundamentals, financial),
    buildBalanceSheetCheck(fundamentals, sector),
    buildOwnershipCheck(fundamentals),
    buildBuyabilityCheck(stock, fundamentals, currentPrice, recent),
  ];
}

export function applyRatingCaps(score, checks) {
  const valuation = (checks || []).find((c) => c.id === 'valuation');
  let next = score;
  if (!valuation || valuation.hasData === false || valuation.score == null) {
    next = Math.min(next, 70);
  } else if (valuation.score < 45) {
    next = Math.min(next, 70);
  }
  return next;
}
