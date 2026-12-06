import { HEAVYWEIGHT_BENCH, HEAVYWEIGHT_CAP, NAME_CAP } from './thresholds.js';

export function nameStats(rows, { constituents = {}, nameCap = NAME_CAP, heavyweightCap = HEAVYWEIGHT_CAP } = {}) {
  const ranked = [...rows].sort((a, b) => b.weight - a.weight || a.symbol.localeCompare(b.symbol));
  const sum = (count) => ranked.slice(0, count).reduce((total, row) => total + row.weight, 0);
  const hhi = ranked.reduce((total, row) => total + row.weight ** 2, 0);
  let running = 0;
  let namesForHalf = 0;
  for (const row of ranked) {
    running += row.weight;
    namesForHalf += 1;
    if (running >= 0.5 - 1e-12) break;
  }
  const flags = ranked.filter((row) => row.weight > capFor(row.symbol, constituents, nameCap, heavyweightCap) + 1e-12)
    .map((row) => ({
      symbol: row.symbol,
      weight: row.weight,
      cap: capFor(row.symbol, constituents, nameCap, heavyweightCap),
    }));
  const top5 = sum(5);
  const count = ranked.length;
  return {
    top1: sum(1),
    top5,
    top10: sum(10),
    effectiveNames: hhi > 0 ? 1 / hhi : 0,
    namesForHalf: count ? namesForHalf : 0,
    flags,
    ranked,
    line: nameLine(count, top5, hhi > 0 ? 1 / hhi : 0, flags),
  };
}

export function capFor(symbol, constituents, nameCap = NAME_CAP, heavyweightCap = HEAVYWEIGHT_CAP) {
  const bench = constituents[String(symbol || '').toUpperCase()] || 0;
  return bench >= HEAVYWEIGHT_BENCH ? heavyweightCap : nameCap;
}

function nameLine(count, top5, effective, flags) {
  if (!count) return 'No priced holding.';
  const capNote = flags.length
    ? `${flags.length} ${flags.length === 1 ? 'name is' : 'names are'} above the cap.`
    : 'No name is above its cap.';
  return `${capNote} Effective names ${effective.toFixed(1)}.`;
}

export function topSentence(names, count) {
  if (!count) return '';
  const pct = Math.round(names.top5 * 100);
  const shown = Math.min(5, count);
  if (shown === 1) return `Your largest stock is ${pct}% of your portfolio.`;
  return `Your top ${shown} stocks are ${pct}% of your portfolio.`;
}
