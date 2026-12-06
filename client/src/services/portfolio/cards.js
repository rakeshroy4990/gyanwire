import { sectorGaps } from './benchmarks.js';
import { breakEvenGain, deepLoserClusters, percentText, rupeeWhole } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

function rowOf(row) {
  return {
    symbol: row.symbol,
    weight: row.weight,
    returnPct: row.returnPct,
    pnl: row.pnl,
    value: row.value,
    sector: row.sector || '',
  };
}

/**
 * Next is the roadmap. These cards are the top steps, plus a review card for deep losses.
 * A snoozed id is hidden here and still counts in the score.
 */
export function buildActionCards({ measured, roadmap, score, snoozed = [] } = {}) {
  if (!measured?.holdings) return [];
  const hidden = new Set(snoozed);
  const cards = [];
  if (score?.confidence?.level === 'Low') {
    for (const step of roadmap?.dataSteps || []) {
      if (!hidden.has(step.id)) cards.push(dataCard(step, measured));
    }
  }
  for (const step of (roadmap?.steps || []).slice(0, 3)) {
    if (hidden.has(step.id)) continue;
    const card = cardFor(step, measured);
    if (card) cards.push(card);
  }
  if (measured.deepLosers.length && !hidden.has('review-losers')) {
    const watch = (roadmap?.watch || []).find((step) => step.id === 'recover-losers');
    cards.push(reviewLosersCard(measured, watch));
  }
  return cards;
}

function cardFor(step, measured) {
  if (step.id === 'diversify-thin-book') return diversifyCard(step, measured);
  if (step.id === 'trim-oversized') return trimCard(step, measured);
  if (step.id === 'consolidate-tiny') return tinyCard(step, measured);
  if (step.id === 'add-sectors') return sectorCard(step, measured);
  if (step.id === 'trim-top-sector' || step.id === 'trim-top5') return trimGroupCard(step, measured);
  return {
    id: step.id,
    title: step.text,
    why: step.reason,
    pointsAtStake: step.deltaPoints,
    effort: step.effort,
    control: step.control,
    how: [
      'Read the holdings named below and the size of each one.',
      'Write down whether the current size still matches the original reason.',
      'If you change anything, stage it and keep the reason with a revisit date.',
    ],
    evidence: (step.symbols || []).map((symbol) => {
      const row = measured.rows.find((item) => item.symbol === symbol);
      return row ? rowOf(row) : { symbol };
    }),
    researchPrompt: step.researchPrompt,
    note: '',
  };
}

function reviewLosersCard(measured, watch) {
  const rows = measured.deepLosers;
  const clusters = deepLoserClusters(rows);
  const cluster = clusters[0]
    ? `${clusters[0].count} of ${rows.length} are in ${clusters[0].sector}.`
    : 'No two of these share a mapped sector.';
  return {
    id: 'review-losers',
    title: `Review ${rows.map((row) => row.symbol).join(', ')}`,
    why: `${rows.length} ${rows.length === 1 ? 'holding is' : 'holdings are'} down more than 25%. ${cluster} Check the business before deciding. The score does not move if you exit.`,
    pointsAtStake: watch?.deltaPoints ?? 0,
    effort: 'high',
    control: 'market',
    how: [
      'Why did it fall: company-specific, sector-wide, or market-wide?',
      'Has the original reason for holding changed?',
      'Look at the last 4 quarters of revenue, profit, and debt.',
      'Compare the position size now with 1% of the book.',
      'Write down keep, reduce, exit, or revisit, with a reason and a date.',
    ],
    evidence: rows.map((row) => ({
      ...rowOf(row),
      locked: row.invested != null ? Math.max(0, row.invested - row.value) : null,
      breakEven: breakEvenGain(row.returnPct),
    })),
    researchPrompt: `Review ${rows.map((row) => row.symbol).join(', ')}. These holdings are down more than 25% from the average price. What would you check in the business and the original reason for holding?`,
    note: 'A realised capital loss in India can be set off against gains and carried forward. Check a tax professional. This is not a prompt to exit.',
  };
}

function diversifyCard(step, measured) {
  return {
    id: step.id,
    title: step.text,
    why: step.reason,
    pointsAtStake: step.deltaPoints,
    effort: step.effort,
    control: step.control,
    how: [
      'Count how many names you need before every holding can sit near 7%.',
      'Direct new money to other holdings or funds instead of topping up the winners.',
      'A broad fund is one route when you do not want to pick one more stock yet.',
      'Leave the strong names alone unless one is above the 15% hard line.',
    ],
    evidence: (step.symbols || []).map((symbol) => {
      const row = measured.rows.find((item) => item.symbol === symbol);
      return row ? rowOf(row) : { symbol };
    }),
    researchPrompt: step.researchPrompt,
    note: 'This path does not ask you to sell a good stock.',
    afterScore: step.cumulativeScore,
  };
}

function trimCard(step, measured) {
  const names = measured.rows.filter((row) => row.inScore !== false && row.weight > T.SINGLE_STOCK_OK);
  return {
    id: step.id,
    title: step.text,
    why: step.reason,
    pointsAtStake: step.deltaPoints,
    effort: step.effort,
    control: step.control,
    how: [
      'The amount above the 7% line is in the table. That is the size being reviewed, not an instruction.',
      'Consider staging any change over several tranches.',
      'Kite stores an average price, so lot-level tax needs the contract note.',
      'Compare the reason for holding with the size before any change.',
    ],
    evidence: names.map((row) => {
      const line = T.SINGLE_STOCK_OK * measured.holdingsValue;
      const excess = Math.max(0, row.value - line);
      return {
        ...rowOf(row),
        line,
        excess,
        lineText: rupeeWhole(line),
        excessText: rupeeWhole(excess),
      };
    }),
    researchPrompt: step.researchPrompt,
    note: 'Review the thesis and the holding period before any change.',
    afterScore: step.cumulativeScore,
  };
}

function tinyCard(step, measured) {
  const tiny = measured.rows.filter((row) => row.weight < T.TINY_POSITION);
  const tied = tiny.reduce((total, row) => total + row.value, 0);
  return {
    id: step.id,
    title: step.text,
    why: `${tiny.length} holdings under 1% tie up ${rupeeWhole(tied)}. ${step.reason}`,
    pointsAtStake: step.deltaPoints,
    effort: step.effort,
    control: step.control,
    how: [
      'The count to consolidate is searched from the smallest holding upward, skipping anything down more than 25%.',
      'Top up a holding you still believe in, fold it into a related holding or fund, or leave it.',
      'The score penalty eases at 10% of names. The scattered label eases at 25%. Both lines are shown on purpose.',
      'Write down the ones you are keeping before changing the rest.',
    ],
    evidence: tiny.map(rowOf),
    researchPrompt: step.researchPrompt,
    note: '',
  };
}

function sectorCard(step, measured) {
  const gaps = sectorGaps(measured);
  return {
    id: step.id,
    title: step.text,
    why: gaps.paused
      ? `Sector data covers ${percentText(measured.sectorCoverage)} of equity. Gap analysis stays paused.`
      : step.reason,
    pointsAtStake: step.deltaPoints,
    effort: step.effort,
    control: step.control,
    how: [
      'A broad index fund, a sector fund, or one company are all valid routes.',
      'The table is the widest gaps versus the bundled Nifty 50 mix, three rows at most.',
      'A sector is listed only when mapped holdings do not already cover it.',
      'Review the thesis before any new position.',
    ],
    evidence: (gaps.rows || []).map((row) => ({
      symbol: row.sector,
      benchmark: row.benchmark,
      yours: row.yours,
      gap: row.gap,
    })),
    researchPrompt: step.researchPrompt,
    note: `Nifty 50 sector mix bundled ${gaps.asOf || ''}.`,
  };
}

function trimGroupCard(step, measured) {
  const symbols = new Set(step.symbols || []);
  const rows = measured.rows.filter((row) => symbols.has(row.symbol));
  return {
    id: step.id,
    title: step.text,
    why: step.reason,
    pointsAtStake: step.deltaPoints,
    effort: step.effort,
    control: step.control,
    how: [
      'The holdings below are the ones carrying this weight.',
      'Consider staging any change, and check the holding period on the contract note.',
      'Review the reason for the size before changing it.',
    ],
    evidence: (rows.length ? rows : measured.rows.filter((row) => symbols.has(row.symbol))).map(rowOf),
    researchPrompt: step.researchPrompt,
    note: 'Review the thesis before any change.',
    afterScore: step.cumulativeScore,
  };
}

function dataCard(step, measured) {
  const unmapped = measured.rows.filter((row) => row.assetClass === 'equity' && !row.sector);
  return {
    id: step.id,
    title: step.text,
    why: step.reason,
    pointsAtStake: 0,
    effort: step.effort,
    control: 'data',
    how: [
      'This does not change the health score.',
      'It raises confidence once more of the equity book has a sector.',
      'Until then, a missing sector is not treated as a sector you lack.',
    ],
    evidence: (unmapped.length ? unmapped : measured.rows.filter((row) => row.assetClass === 'other')).map(rowOf),
    researchPrompt: '',
    note: step.reason,
  };
}

export function isReviewSnoozed(reviewedAt, now = Date.now()) {
  if (reviewedAt == null) return false;
  const age = now - Number(reviewedAt);
  return age >= 0 && age < T.REVIEW_SNOOZE_DAYS * 24 * 60 * 60 * 1000;
}
