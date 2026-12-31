import { diagnoseConcentration, gapToCap } from './leverage.js';
import { measurePortfolio, percentText, rupeeWhole } from './metrics.js';
import { THRESHOLDS as T } from './thresholds.js';

function rawOf(row) {
  const qty = row.quantity > 0 ? row.quantity : 1;
  return {
    symbol: row.symbol,
    quantity: qty,
    lastPrice: row.value / qty,
    averagePrice: row.invested != null ? row.invested / qty : undefined,
    sector: row.sector,
    assetClass: row.assetClass,
    beta: row.beta,
    dividendYield: row.dividendYield,
    dayChange: row.dayChange,
    dayChangePercentage: row.dayChangeRatio != null ? row.dayChangeRatio * 100 : undefined,
    trades: row.trades,
  };
}

function scaleRow(row, factor) {
  const next = { ...row, value: row.value * factor };
  if (row.invested != null) next.invested = row.invested * factor;
  if (row.pnl != null && row.invested != null) next.pnl = next.value - next.invested;
  else if (row.pnl != null) next.pnl = row.pnl * factor;
  if (row.dayChange != null) next.dayChange = row.dayChange * factor;
  next.returnPct = next.invested ? (next.value - next.invested) / next.invested : row.returnPct;
  return next;
}

export function scoreContext(measured, { news = [], watchlist = [] } = {}) {
  return {
    ...measured,
    rows: (measured.rows || []).map((row) => ({ ...row, trades: [...(row.trades || [])] })),
    pool: measured.pool || 0,
    needsFreshMoney: false,
    news: news || [],
    watchlist: watchlist || [],
  };
}

function settle(ctx) {
  const measured = measurePortfolio(ctx.rows.map(rawOf), ctx.cash);
  return {
    ...measured,
    pool: ctx.pool,
    needsFreshMoney: Boolean(ctx.needsFreshMoney),
    news: ctx.news,
    watchlist: ctx.watchlist,
  };
}

function missingSectors(ctx) {
  const held = new Set((ctx.sectorWeights || []).map((sector) => sector.name));
  return (ctx.watchlist || []).filter((name) => name && !held.has(name));
}

function oversized(ctx) {
  return ctx.rows.filter((row) => row.inScore !== false && row.weight > T.SINGLE_STOCK_OK);
}

function list(symbols) {
  return symbols.filter((symbol) => symbol && !String(symbol).startsWith('NEW:')).join(', ');
}

export const MOVES = [
  {
    id: 'trim-oversized',
    control: 'you',
    effort: 'low',
    applies(ctx) {
      if (!oversized(ctx).length) return false;
      if (!T.QUALITY_AWARE_LEVER) return true;
      const diagnosis = diagnoseConcentration(ctx, { news: ctx.news || [] });
      if (diagnosis.cause === 'thin-book') return false;
      if (diagnosis.cause === 'weak-oversized') return diagnosis.weak.length > 0;
      return diagnosis.hard.length > 0;
    },
    transform(ctx) {
      const total = ctx.holdingsValue;
      let pool = ctx.pool;
      const diagnosis = T.QUALITY_AWARE_LEVER
        ? diagnoseConcentration(ctx, { news: ctx.news || [] })
        : null;
      const trimSet = new Set(
        !diagnosis
          ? oversized(ctx).map((row) => row.symbol)
          : diagnosis.cause === 'weak-oversized'
            ? diagnosis.weak.map((row) => row.symbol)
            : diagnosis.hard.map((row) => row.symbol),
      );
      const rows = ctx.rows.map((row) => {
        if (!trimSet.has(row.symbol) || row.weight <= T.SINGLE_STOCK_OK) return { ...row };
        const target = T.SINGLE_STOCK_OK * total;
        if (!(row.value > target)) return { ...row };
        pool += row.value - target;
        return scaleRow(row, target / row.value);
      });
      return settle({ ...ctx, rows, pool });
    },
    symbols(ctx) {
      if (!T.QUALITY_AWARE_LEVER) return oversized(ctx).map((row) => row.symbol);
      const diagnosis = diagnoseConcentration(ctx, { news: ctx.news || [] });
      if (diagnosis.cause === 'weak-oversized') return diagnosis.weak.map((row) => row.symbol);
      return diagnosis.hard.map((row) => row.symbol);
    },
    text(ctx) {
      const symbols = this.symbols(ctx);
      return `Consider bringing ${list(symbols)} down to 7% of the book. Review the thesis and the tax on each lot before any change.`;
    },
    reason(ctx) {
      return `${list(this.symbols(ctx))} ${this.symbols(ctx).length === 1 ? 'is' : 'are'} above the trim line.`;
    },
    researchPrompt(ctx) {
      const symbols = list(this.symbols(ctx));
      return `Review ${symbols}. What would you want to be true before changing the size, including the original reason for holding and the tax on the lot?`;
    },
  },
  {
    id: 'diversify-thin-book',
    control: 'you',
    effort: 'med',
    applies(ctx) {
      if (!T.QUALITY_AWARE_LEVER) return false;
      const diagnosis = diagnoseConcentration(ctx, { news: ctx.news || [] });
      return diagnosis.cause === 'thin-book';
    },
    transform(ctx) {
      const gap = gapToCap(ctx);
      const names = Math.min(8, Math.max(1, gap.names || 1));
      const fresh = gap.newMoney > 0 ? gap.newMoney : T.MOVE_NEW_POSITION_WEIGHT * ctx.holdingsValue * names;
      const unit = fresh / names;
      const rows = ctx.rows.map((row) => ({ ...row }));
      for (let index = 0; index < names; index += 1) {
        rows.push({
          symbol: `NEW:Name ${index + 1}`,
          assetClass: 'equity',
          sector: '',
          value: unit,
          invested: unit,
          quantity: 1,
          pnl: 0,
          returnPct: 0,
          synthetic: true,
          trades: [],
        });
      }
      return settle({ ...ctx, rows, pool: ctx.pool, needsFreshMoney: false });
    },
    symbols: (ctx) => oversized(ctx).map((row) => row.symbol),
    text(ctx) {
      const gap = gapToCap(ctx);
      const names = Math.max(1, gap.names || 1);
      return `Your book has ${ctx.holdings} stocks, so ${list(this.symbols(ctx))} carry large weights. Illustration: directing ${rupeeWhole(gap.newMoney)} of additional capital elsewhere could dilute these weights without selling. ${names} slots are hypothetical, not assessed companies.`;
    },
    reason(ctx) {
      return `Current weights exceed the configured concentration guideline.`;
    },
    researchPrompt(ctx) {
      return `This book has ${ctx.holdings} holdings, so ${list(this.symbols(ctx))} look large. Which other names or funds would you consider before changing the size of the winners?`;
    },
  },
  {
    id: 'trim-top-sector',
    control: 'you',
    effort: 'med',
    applies(ctx) {
      const top = ctx.sectorWeights[0];
      if (!top || top.weight <= T.SECTOR_WARN) return false;
      return ctx.holdingsValue * (1 - top.weight) > 0;
    },
    transform(ctx) {
      const top = ctx.sectorWeights[0];
      const total = ctx.holdingsValue;
      const sectorValue = top.weight * total;
      const outside = total - sectorValue;
      const target = (T.SECTOR_WARN * outside) / (1 - T.SECTOR_WARN);
      const factor = sectorValue > 0 ? target / sectorValue : 1;
      let pool = ctx.pool;
      const symbols = new Set(top.symbols);
      const rows = ctx.rows.map((row) => {
        if (!symbols.has(row.symbol) || !(factor < 1)) return { ...row };
        pool += row.value * (1 - factor);
        return scaleRow(row, factor);
      });
      return settle({ ...ctx, rows, pool });
    },
    symbols: (ctx) => [...(ctx.sectorWeights[0]?.symbols || [])],
    text(ctx) {
      const top = ctx.sectorWeights[0];
      return `Consider lowering ${top.name} from ${percentText(top.weight)} toward 30%. Review the thesis before any change.`;
    },
    reason(ctx) {
      const top = ctx.sectorWeights[0];
      return `${top.name} is ${percentText(top.weight)} of the book.`;
    },
    researchPrompt(ctx) {
      const top = ctx.sectorWeights[0];
      return `Review concentration in ${top.name} at ${percentText(top.weight)}. What would a weight closer to 30% change, and what is the reason for the current size?`;
    },
  },
  {
    id: 'trim-top5',
    control: 'you',
    effort: 'med',
    applies: (ctx) => ctx.top5 != null && ctx.top5 > T.TOP5_WARN && ctx.rows.filter((row) => row.inScore !== false).length > 5,
    transform(ctx) {
      const basis = ctx.rows.filter((row) => row.inScore !== false);
      const leaders = new Set(basis.slice(0, 5).map((row) => row.symbol));
      const total = ctx.holdingsValue;
      const leaderValue = basis.slice(0, 5).reduce((sum, row) => sum + row.value, 0);
      const outside = total - leaderValue;
      const target = outside;
      const factor = leaderValue > 0 ? target / leaderValue : 1;
      let pool = ctx.pool;
      const rows = ctx.rows.map((row) => {
        if (!leaders.has(row.symbol) || !(factor < 1)) return { ...row };
        pool += row.value * (1 - factor);
        return scaleRow(row, factor);
      });
      return settle({ ...ctx, rows, pool });
    },
    symbols: (ctx) => ctx.rows.filter((row) => row.inScore !== false).slice(0, 5).map((row) => row.symbol),
    text: (ctx) => `Consider lowering the top 5 (${list(ctx.topSymbols)}) from ${percentText(ctx.top5)} toward 50%. Review the thesis before any change.`,
    reason: (ctx) => `The top 5 are ${percentText(ctx.top5)} of the book.`,
    researchPrompt: (ctx) => `Review the top 5 holdings (${list(ctx.topSymbols)}), which are ${percentText(ctx.top5)} of the book. What would you check before making any one of them smaller?`,
  },
  {
    id: 'consolidate-tiny',
    control: 'you',
    effort: 'med',
    applies(ctx) {
      if (ctx.tinySharePct == null || ctx.tinySharePct <= T.TINY_SHARE_OK) return false;
      return ctx.rows.some((row) => row.weight < T.TINY_POSITION && !(row.returnPct <= -T.DEEP_LOSS));
    },
    transform(ctx) {
      let rows = ctx.rows.map((row) => ({ ...row }));
      let pool = ctx.pool;
      let guard = rows.length;
      while (guard > 0) {
        guard -= 1;
        const total = rows.reduce((sum, row) => sum + row.value, 0);
        if (!(total > 0)) break;
        const under = (row) => row.value / total < T.TINY_POSITION;
        const share = (rows.filter(under).length / rows.length) * 100;
        const removable = rows
          .filter((row) => under(row) && !(row.returnPct <= -T.DEEP_LOSS))
          .sort((a, b) => a.value - b.value || a.symbol.localeCompare(b.symbol));
        if (share <= T.TINY_SHARE_OK || !removable.length) break;
        pool += removable[0].value;
        rows = rows.filter((row) => row.symbol !== removable[0].symbol);
      }
      return settle({ ...ctx, rows, pool });
    },
    symbols(ctx) {
      return ctx.rows.filter((row) => row.weight < T.TINY_POSITION && !(row.returnPct <= -T.DEEP_LOSS)).map((row) => row.symbol);
    },
    text(ctx) {
      return `Consider consolidating ${this.symbols(ctx).length} holdings under 1% so they are 10% of the names or fewer. Review which ones you still want before any change.`;
    },
    reason: (ctx) => `${Math.round(ctx.tinySharePct)}% of holdings are under 1%. The score penalty starts above 10%. The scattered label starts at 25%.`,
    researchPrompt(ctx) {
      return `Review the holdings under 1%: ${list(this.symbols(ctx))}. Which are still part of the thesis, and which are too small to matter?`;
    },
  },
  {
    id: 'add-sectors',
    control: 'you',
    effort: 'med',
    applies(ctx) {
      if (ctx.sectorCoverage != null && ctx.sectorCoverage < T.SECTOR_COVERAGE_MIN) return false;
      return missingSectors(ctx).length > 0;
    },
    transform(ctx) {
      const missing = missingSectors(ctx).slice(0, T.MAX_NEW_SECTORS_PER_MOVE);
      const unit = T.MOVE_NEW_POSITION_WEIGHT * ctx.holdingsValue;
      let pool = ctx.pool;
      const rows = ctx.rows.map((row) => ({ ...row }));
      if (!(unit > 0) || pool + 1e-6 < unit) {
        return settle({ ...ctx, rows, pool, needsFreshMoney: missing.length > 0 });
      }
      for (const sector of missing) {
        if (pool + 1e-6 < unit) break;
        pool -= unit;
        rows.push({
          symbol: `NEW:${sector}`,
          assetClass: 'equity',
          sector,
          value: unit,
          invested: unit,
          quantity: 1,
          pnl: 0,
          returnPct: 0,
          synthetic: true,
          trades: [],
        });
      }
      return settle({ ...ctx, rows, pool, needsFreshMoney: false });
    },
    symbols: () => [],
    text(ctx) {
      const missing = missingSectors(ctx).slice(0, T.MAX_NEW_SECTORS_PER_MOVE);
      return `Consider about a 3% position in ${missing.join(', ')}, where this book has no mapped holding. A broad fund is one route. Review the thesis before any change.`;
    },
    reason: (ctx) => `${missingSectors(ctx).slice(0, T.MAX_NEW_SECTORS_PER_MOVE).join(', ')} ${missingSectors(ctx).length === 1 ? 'is' : 'are'} not in this book.`,
    researchPrompt(ctx) {
      const missing = missingSectors(ctx).slice(0, T.MAX_NEW_SECTORS_PER_MOVE);
      return `Review sectors with no mapped holding yet: ${missing.join(', ')}. A broad fund or a single company are both routes. What would you want to know first?`;
    },
  },
  {
    id: 'recover-losers',
    control: 'market',
    effort: 'high',
    applies: (ctx) => ctx.deepLosers.some((row) => row.invested > 0),
    transform(ctx) {
      const losers = new Set(ctx.deepLosers.map((row) => row.symbol));
      const nextReturn = -T.DEEP_LOSS + 0.001;
      const rows = ctx.rows.map((row) => {
        if (!losers.has(row.symbol) || !(row.invested > 0)) return { ...row };
        const value = row.invested * (1 + nextReturn);
        return { ...row, value, returnPct: nextReturn, pnl: value - row.invested };
      });
      return settle({ ...ctx, rows });
    },
    symbols: (ctx) => ctx.deepLosers.map((row) => row.symbol),
    text(ctx) {
      const symbols = this.symbols(ctx);
      return `If ${list(symbols)} recover to just above a 25% loss, holding quality changes. This is a watch, not a task.`;
    },
    reason(ctx) {
      const count = this.symbols(ctx).length;
      return `${count} ${count === 1 ? 'holding is' : 'holdings are'} down more than 25%.`;
    },
    researchPrompt(ctx) {
      return `Review ${list(this.symbols(ctx))}. These holdings are down more than 25% from the average price. What would you check in the business and the original reason for holding?`;
    },
  },
  {
    id: 'complete-sector-map',
    control: 'data',
    effort: 'low',
    applies: (ctx) => ctx.sectorCoverage != null && ctx.sectorCoverage < T.SECTOR_COVERAGE_MIN,
    transform: (ctx) => settle({ ...ctx, rows: ctx.rows.map((row) => ({ ...row })) }),
    symbols(ctx) {
      return ctx.rows.filter((row) => row.assetClass === 'equity' && !row.sector).map((row) => row.symbol);
    },
    text: (ctx) => `Sector data covers ${percentText(ctx.sectorCoverage)} of equity. Gap analysis stays paused until more holdings are mapped.`,
    reason: (ctx) => `Sector data covers ${percentText(ctx.sectorCoverage)} of equity.`,
    researchPrompt: () => '',
  },
  {
    id: 'tag-asset-classes',
    control: 'data',
    effort: 'low',
    applies: (ctx) => ctx.rows.some((row) => row.assetClass === 'other'),
    transform: (ctx) => settle({ ...ctx, rows: ctx.rows.map((row) => ({ ...row })) }),
    symbols: (ctx) => ctx.rows.filter((row) => row.assetClass === 'other').map((row) => row.symbol),
    text: () => 'Some holdings are not tagged as a stock, fund, ETF, or gold bond, so they stay out of the sector read.',
    reason: () => 'Asset class is missing on at least one holding.',
    researchPrompt: () => '',
  },
];

export function findMove(id) {
  return MOVES.find((move) => move.id === id) || null;
}

/** One what-if. `needsFreshMoney` means the move did not change the book. */
export function previewMove(measured, id, extras = {}) {
  const move = findMove(id);
  if (!move) return null;
  const before = scoreContext(measured, extras);
  if (!move.applies(before)) return { move, applies: false, delta: 0, after: null };
  const after = move.transform(before);
  return { move, applies: true, before, after, needsFreshMoney: after.needsFreshMoney };
}

export function releasedRupees(before, after) {
  if (!before || !after) return 0;
  return Math.max(0, (before.holdingsValue || 0) - (after.holdingsValue || 0));
}

export function describeMove(move, ctx) {
  return {
    id: move.id,
    text: move.text(ctx),
    reason: move.reason(ctx),
    researchPrompt: move.researchPrompt(ctx),
    symbols: (move.symbols(ctx) || []).filter((symbol) => !String(symbol).startsWith('NEW:')),
    effort: move.effort,
    control: move.control,
  };
}
