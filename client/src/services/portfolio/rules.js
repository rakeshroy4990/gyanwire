import { rankedMovers, percentText, rupeeWhole } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

const META = {
  'profit-breadth': { pillar: 'quality', noFixReason: 'Already in the range this score looks for.' },
  'no-giant': { pillar: 'concentration', noFixReason: 'Already in the range this score looks for.' },
  diversified: { pillar: 'diversification', noFixReason: 'Already in the range this score looks for.' },
  'cash-buffer': { pillar: null, noFixReason: 'Cash is context. It is not part of the health score.' },
  'top-winners': { pillar: 'quality', noFixReason: 'Already in the range this score looks for.' },
  'low-drawdown': { pillar: 'quality', noFixReason: 'Already in the range this score looks for.' },
  'sector-concentration': { pillar: 'concentration', fixActionId: 'trim-top-sector' },
  'single-stock': { pillar: 'concentration', fixActionId: 'diversify-or-trim' },
  'top5-heavy': { pillar: 'concentration', fixActionId: 'trim-top5' },
  'deep-losers': { pillar: 'quality', fixActionId: 'review-losers' },
  'tiny-positions': { pillar: 'concentration', fixActionId: 'consolidate-tiny' },
  'idle-cash': { pillar: null, noFixReason: 'Cash is context. It is not part of the health score.' },
  'thin-cash': { pillar: null, noFixReason: 'Cash is context. It is not part of the health score.' },
  'negative-news': { pillar: 'momentum', noFixReason: 'News is a watch. It does not name a holding change.' },
  'margin-used': { pillar: null, noFixReason: 'Margin is borrowing. It is not part of the health score.' },
};

function insight(id, text, impact, symbols, severity, extra = {}) {
  const meta = META[id] || {};
  const status = severity === 'good' ? 'good' : 'attention';
  return {
    id,
    text,
    plainEnglish: extra.plainEnglish || text,
    impact,
    symbols: [...symbols],
    severity,
    status,
    metric: extra.metric || null,
    gap: extra.gap ?? null,
    pillar: meta.pillar ?? null,
    pointsAtStake: extra.pointsAtStake ?? null,
    fixActionId: meta.fixActionId ?? null,
    noFixReason: meta.fixActionId ? null : (meta.noFixReason || 'Already in the range this score looks for.'),
  };
}

function action(id, text, reason, researchPrompt, symbols, impact) {
  return { id, text, reason, researchPrompt, symbols: [...symbols], impact };
}

function rank(items, limit) {
  return [...items].sort((a, b) => b.impact - a.impact || a.id.localeCompare(b.id)).slice(0, limit);
}

const winnersOf = (ctx) => rankedMovers(ctx.rows).gainers;

export const RULES = [
  {
    id: 'profit-breadth',
    kind: 'good',
    applies: (ctx) => ctx.returnCount > 0 && ctx.profitRatio >= T.PROFIT_RATIO_GOOD,
    build: (ctx) => insight(
      'profit-breadth',
      `${ctx.profitableCount} of ${ctx.returnCount} holdings are in profit (${percentText(ctx.profitRatio)})`,
      Math.round(ctx.profitRatio * 100),
      ctx.rows.filter((row) => row.returnPct > 0).map((row) => row.symbol),
      'good',
    ),
  },
  {
    id: 'no-giant',
    kind: 'good',
    applies: (ctx) => ctx.holdings > 0 && ctx.maxWeight != null && ctx.maxWeight <= T.SINGLE_STOCK_OK,
    build: (ctx) => insight(
      'no-giant',
      `Largest position is only ${percentText(ctx.maxWeight)}`,
      Math.round(((T.SINGLE_STOCK_OK - ctx.maxWeight) / T.SINGLE_STOCK_OK) * 50) + 40,
      [ctx.largestSymbol],
      'good',
    ),
  },
  {
    id: 'diversified',
    kind: 'good',
    applies: (ctx) => ctx.sectors >= T.MIN_SECTORS_GOOD && ctx.effectiveN != null && ctx.effectiveN >= T.EFFECTIVE_N_GOOD,
    build: (ctx) => {
      const sectorBoost = Math.min(1, ctx.sectors / 12);
      const breadth = Math.min(1, Math.max(0, ctx.effectiveN - T.EFFECTIVE_N_GOOD) / 20);
      return insight(
        'diversified',
        `Spread across ${ctx.sectors} sectors`,
        Math.round(70 + 30 * ((sectorBoost + breadth) / 2)),
        ctx.rows.map((row) => row.symbol),
        'good',
      );
    },
  },
  {
    id: 'cash-buffer',
    kind: 'good',
    applies: (ctx) => ctx.cashPct != null && ctx.cashPct >= T.CASH_BAND_LOW && ctx.cashPct <= T.CASH_BAND_HIGH,
    build: () => insight(
      'cash-buffer',
      'Cash is inside a 5–15% band',
      64,
      [],
      'good',
    ),
  },
  {
    id: 'top-winners',
    kind: 'good',
    applies: (ctx) => winnersOf(ctx).length > 0,
    build: (ctx) => {
      const winners = winnersOf(ctx).slice(0, 3);
      const list = winners.map((row) => (
        row.returnPct == null ? row.symbol : `${row.symbol} ${percentText(row.returnPct)}`
      )).join(', ');
      return insight(
        'top-winners',
        `Top winners: ${list}`,
        48,
        winners.map((row) => row.symbol),
        'good',
      );
    },
  },
  {
    id: 'low-drawdown',
    kind: 'good',
    applies: (ctx) => ctx.returnCount > 0 && ctx.deepLosers.length === 0,
    build: (ctx) => insight(
      'low-drawdown',
      'No holding is down more than 25%',
      42,
      ctx.rows.filter((row) => row.returnPct != null).map((row) => row.symbol),
      'good',
    ),
  },
  {
    id: 'sector-concentration',
    kind: 'bad',
    applies: (ctx) => ctx.sectorWeights.some((sector) => sector.weight >= T.SECTOR_WARN),
    build: (ctx) => {
      const hot = ctx.sectorWeights.filter((sector) => sector.weight >= T.SECTOR_WARN);
      const lead = hot[0];
      const high = lead.weight >= T.SECTOR_HIGH;
      const text = hot.length === 1
        ? `${lead.name} is ${percentText(lead.weight)} of the book`
        : `${hot.map((sector) => sector.name).join(' + ')} = ${percentText(hot.reduce((total, sector) => total + sector.weight, 0))}`;
      return insight(
        'sector-concentration',
        text,
        Math.min(100, Math.round((high ? 70 : 55) + (lead.weight - T.SECTOR_WARN) * 100)),
        hot.flatMap((sector) => sector.symbols),
        high ? 'high' : 'warn',
      );
    },
  },
  {
    id: 'single-stock',
    kind: 'bad',
    applies: (ctx) => ctx.rows.some((row) => row.inScore !== false && row.weight >= T.SINGLE_STOCK_WARN),
    build: (ctx) => {
      const big = ctx.rows.filter((row) => row.inScore !== false && row.weight >= T.SINGLE_STOCK_WARN);
      const text = big.length === 1
        ? `${big[0].symbol} is ${percentText(big[0].weight)} of the book`
        : `${big.length} holdings at or above 10%: ${big.map((row) => row.symbol).join(', ')}`;
      return insight(
        'single-stock',
        text,
        Math.min(98, Math.round(50 + big[0].weight * 80)),
        big.map((row) => row.symbol),
        big[0].weight >= 0.15 ? 'high' : 'warn',
      );
    },
  },
  {
    id: 'top5-heavy',
    kind: 'bad',
    applies: (ctx) => ctx.top5 != null && ctx.top5 >= T.TOP5_WARN,
    build: (ctx) => insight(
      'top5-heavy',
      `Top 5 holdings are ${percentText(ctx.top5)} of the book: ${ctx.topSymbols.join(', ')}`,
      Math.min(90, Math.round(40 + ctx.top5 * 40)),
      ctx.topSymbols,
      'warn',
    ),
  },
  {
    id: 'deep-losers',
    kind: 'bad',
    applies: (ctx) => ctx.deepLosers.length >= T.DEEP_LOSS_COUNT_WARN,
    build: (ctx) => {
      const locked = ctx.deepLosers.reduce((total, row) => {
        if (row.invested == null) return total;
        return total + Math.max(0, row.invested - row.value);
      }, 0);
      const named = ctx.deepLosers.map((row) => row.symbol).join(', ');
      return insight(
        'deep-losers',
        `${ctx.deepLosers.length} holdings down more than 25% (${named}), ${rupeeWhole(locked)} locked`,
        Math.min(96, 60 + ctx.deepLosers.length * 5),
        ctx.deepLosers.map((row) => row.symbol),
        ctx.deepLosers.length >= 5 ? 'high' : 'warn',
      );
    },
  },
  {
    id: 'tiny-positions',
    kind: 'bad',
    applies: (ctx) => ctx.holdings > 0 && ctx.tinyRatio >= T.TINY_COUNT_WARN,
    build: (ctx) => {
      const tiny = ctx.rows.filter((row) => row.weight < T.TINY_POSITION);
      const shown = tiny.slice(0, 8).map((row) => row.symbol).join(', ');
      const rest = tiny.length > 8 ? ` and ${tiny.length - 8} more` : '';
      return insight(
      'tiny-positions',
      `${ctx.tinyCount} of ${ctx.holdings} holdings are under 1% (${shown}${rest}) — noise, not impact`,
      Math.round(ctx.tinyRatio * 80),
      tiny.map((row) => row.symbol),
      'warn',
    );
    },
  },
  {
    id: 'idle-cash',
    kind: 'bad',
    applies: (ctx) => ctx.cashPct != null && ctx.cashPct >= T.CASH_HIGH,
    build: (ctx) => insight(
      'idle-cash',
      `Idle cash ${percentText(ctx.cashPct)}, drag ≈ ${rupeeWhole(ctx.cashDragMonthly)}/month`,
      Math.min(85, Math.round(50 + ctx.cashPct * 40)),
      [],
      'warn',
    ),
  },
  {
    id: 'thin-cash',
    kind: 'bad',
    applies: (ctx) => ctx.cashPct != null && ctx.cashPct < T.CASH_LOW,
    build: (ctx) => insight(
      'thin-cash',
      `Cash buffer is ${percentText(ctx.cashPct)}, thin for a dip`,
      Math.round(((T.CASH_LOW - ctx.cashPct) / T.CASH_LOW) * 40) + 40,
      [],
      'warn',
    ),
  },
  {
    id: 'negative-news',
    kind: 'bad',
    applies: (ctx) => negativeHits(ctx).length > 0,
    build: (ctx) => {
      const hits = negativeHits(ctx);
      const symbols = [...new Set(hits.map((item) => item.symbol))];
      return insight(
        'negative-news',
        `${symbols.length} ${symbols.length === 1 ? 'holding has' : 'holdings have'} negative news`,
        Math.min(88, 45 + symbols.length * 8),
        symbols,
        'warn',
      );
    },
  },
  {
    id: 'review-losers',
    kind: 'action',
    applies: (ctx) => ctx.deepLosers.length > 0,
    build: (ctx) => {
      const symbols = ctx.deepLosers.map((row) => row.symbol);
      const names = symbols.join(', ');
      return action(
        'review-losers',
        `Review ${names}`,
        `${symbols.length} ${symbols.length === 1 ? 'holding is' : 'holdings are'} down more than 25% from the average price.`,
        `Review ${names}. These holdings are down more than 25% from the average price. What would you check in the business and the original reason for holding before deciding what to do?`,
        symbols,
        symbols.length >= T.DEEP_LOSS_COUNT_WARN ? 70 : 40,
      );
    },
  },
  {
    id: 'fill-underweight-sectors',
    kind: 'action',
    applies: (ctx) => (
      (ctx.sectorCoverage == null || ctx.sectorCoverage >= T.SECTOR_COVERAGE_MIN)
      && missingSectors(ctx).length > 0
      && ctx.sectors > 0
    ),
    build: (ctx) => {
      const missing = missingSectors(ctx).slice(0, T.SECTOR_BENCHMARK_MAX_ROWS);
      return action(
        'fill-underweight-sectors',
        `Review ${missing.length} sector ${missing.length === 1 ? 'gap' : 'gaps'} against the index`,
        `${missing.join(', ')} ${missing.length === 1 ? 'has' : 'have'} no mapped holding in this book.`,
        `Review sectors with no mapped holding yet: ${missing.join(', ')}. A broad fund or a single company are both routes. What would you want to know first?`,
        [],
        35,
      );
    },
  },
  {
    id: 'deploy-cash-in-tranches',
    kind: 'action',
    applies: (ctx) => ctx.cashPct != null && ctx.cashPct >= T.CASH_HIGH,
    build: (ctx) => action(
      'deploy-cash-in-tranches',
      'Consider deploying idle cash in 3 tranches',
      `Idle cash is ${percentText(ctx.cashPct)} of the account.`,
      `Idle cash is ${percentText(ctx.cashPct)} of the account. Consider three tranches instead of moving it all at once. What would you want to be true before each tranche?`,
      [],
      55,
    ),
  },
  {
    id: 'trim-top-sector',
    kind: 'action',
    applies: (ctx) => ctx.sectorWeights.some((sector) => sector.weight >= T.SECTOR_WARN),
    build: (ctx) => {
      const top = ctx.sectorWeights.find((sector) => sector.weight >= T.SECTOR_WARN);
      return action(
        'trim-top-sector',
        `Review concentration in ${top.name}`,
        `${top.name} is ${percentText(top.weight)} of the book.`,
        `Review the ${top.name} weight at ${percentText(top.weight)}. Consider whether that concentration is intentional, and what a smaller weight would change.`,
        top.symbols,
        60,
      );
    },
  },
  {
    id: 'margin-used',
    kind: 'bad',
    applies: (ctx) => Number(ctx.marginUsed) > 0,
    build: (ctx) => insight(
      'margin-used',
      `You are using ${rupeeWhole(ctx.marginUsed)} of margin; gains and losses are amplified`,
      30,
      [],
      'warn',
    ),
  },
];

function negativeHits(ctx) {
  const held = new Set(ctx.rows.map((row) => row.symbol.toUpperCase()));
  return (ctx.news || []).filter((item) => item?.negative && held.has(String(item.symbol || '').toUpperCase()));
}

function missingSectors(ctx) {
  const held = new Set(ctx.sectorWeights.map((sector) => sector.name));
  return (ctx.watchlist || []).filter((name) => name && !held.has(name));
}

export function evaluateRules(measured, { news = [], watchlist = [], marginUsed = 0 } = {}) {
  const ctx = { ...measured, news, watchlist, marginUsed };
  const good = [];
  const bad = [];
  const actions = [];
  for (const rule of RULES) {
    if (!rule.applies(ctx)) continue;
    const built = rule.build(ctx);
    if (!built) continue;
    if (rule.kind === 'good') good.push(built);
    else if (rule.kind === 'bad') bad.push(built);
    else actions.push(built);
  }
  return {
    good: rank(good, T.MAX_GOOD),
    bad: rank(bad, T.MAX_BAD),
    actions: rank(actions, T.MAX_ACTIONS).map(({ impact, ...item }) => item),
  };
}
