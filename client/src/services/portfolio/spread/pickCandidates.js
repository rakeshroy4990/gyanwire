import { UNIVERSE } from '../../concentration/universe.js';

const CAP_RANK = { large: 0, mid: 1, small: 2 };

function upper(value) {
  return String(value || '').trim().toUpperCase();
}

function asSet(list) {
  return new Set((list || []).map(upper).filter(Boolean));
}

/** Flatten the existing concentration UNIVERSE into pickCandidates records. */
export function universeListFromRepo() {
  return Object.entries(UNIVERSE).map(([symbol, meta], index) => ({
    symbol,
    // UNIVERSE has no company name; industry is the closest existing label (avoid repeating symbol).
    name: meta?.industry || '',
    sector: meta?.sector || 'Unmapped',
    marketCapBucket: meta?.cap || 'large',
    _index: index,
  }));
}

function withSector(record) {
  const sector = String(record?.sector || '').trim() || 'Unmapped';
  return { ...record, sector };
}

function sectorRank(pool, mappedSectorWeights = {}) {
  const sectors = [...new Set(pool.map((row) => row.sector))];
  return sectors.sort((a, b) => {
    const wa = mappedSectorWeights[a] ?? 0;
    const wb = mappedSectorWeights[b] ?? 0;
    if (wa !== wb) return wa - wb;
    return a.localeCompare(b);
  });
}

function pickFirstInSector(remaining, sector) {
  const candidates = remaining.filter((row) => row.sector === sector);
  if (!candidates.length) return null;
  return [...candidates].sort((a, b) => {
    const ca = CAP_RANK[a.marketCapBucket] ?? 99;
    const cb = CAP_RANK[b.marketCapBucket] ?? 99;
    if (ca !== cb) return ca - cb;
    return (a._index ?? 0) - (b._index ?? 0);
  })[0];
}

/** Sectors the book does not already hold. If every sector is held, keep the full list. */
function sectorsStillOpen(ranks, mappedSectorWeights = {}) {
  const open = ranks.filter((sector) => {
    if (!Object.prototype.hasOwnProperty.call(mappedSectorWeights, sector)) return true;
    return mappedSectorWeights[sector] == null;
  });
  return open.length ? open : ranks;
}

function reasonFor(sector, mappedSectorWeights = {}) {
  const has = Object.prototype.hasOwnProperty.call(mappedSectorWeights, sector);
  const weight = mappedSectorWeights[sector];
  if (!has || weight === 0 || weight == null) {
    return `You hold nothing in ${sector} yet`;
  }
  const rounded = Math.round(Number(weight) * 10) / 10;
  return `Only ${rounded}% of your mapped equity is in ${sector}`;
}

function joinNames(names) {
  const list = [...new Set((names || []).map((name) => String(name || '').trim()).filter(Boolean))];
  if (list.length <= 1) return list[0] || '';
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** Why this name, and why new money should go here instead of into names already owned. */
export function whyAdd({ symbol, sector, mappedSectorWeights = {}, overCapSymbols = [] } = {}) {
  const gap = reasonFor(sector, mappedSectorWeights);
  const stock = `${symbol} is the largest name in ${sector} that you do not already own.`;
  const crowded = joinNames(overCapSymbols);
  const add = crowded
    ? `Add it with new money instead of putting more into ${crowded}.`
    : 'Add it with new money so the book depends on more than the names you already hold.';
  return `${gap}. ${stock} ${add}`;
}

/**
 * Deterministic candidate picker. No randomness, no LLM, no dates.
 * Round-robins across underweight sectors so the first round has distinct sectors.
 */
export function pickCandidates({
  universe = [],
  heldSymbols = [],
  overCapSymbols = [],
  mappedSectorWeights = {},
  count = 0,
} = {}) {
  const held = asSet(heldSymbols);
  const overCap = asSet(overCapSymbols);
  const target = Math.max(0, Math.round(Number(count) || 0));

  let pool = (universe || [])
    .map((row, index) => withSector({
      symbol: String(row?.symbol || '').trim(),
      name: String(row?.name || row?.symbol || '').trim(),
      sector: row?.sector,
      marketCapBucket: row?.marketCapBucket,
      _index: row?._index ?? index,
    }))
    .filter((row) => row.symbol)
    .filter((row) => !held.has(upper(row.symbol)) && !overCap.has(upper(row.symbol)));

  if (!target || !pool.length) return [];

  const ranks = sectorsStillOpen(sectorRank(pool, mappedSectorWeights), mappedSectorWeights);
  const picked = [];
  const remaining = [...pool];

  while (picked.length < target && remaining.length) {
    let took = false;
    for (const sector of ranks) {
      if (picked.length >= target) break;
      const next = pickFirstInSector(remaining, sector);
      if (!next) continue;
      picked.push({
        symbol: next.symbol,
        name: next.name || next.symbol,
        sector: next.sector,
        reason: reasonFor(next.sector, mappedSectorWeights),
        why: whyAdd({
          symbol: next.symbol,
          sector: next.sector,
          mappedSectorWeights,
          overCapSymbols,
        }),
      });
      const idx = remaining.findIndex((row) => upper(row.symbol) === upper(next.symbol));
      if (idx >= 0) remaining.splice(idx, 1);
      took = true;
    }
    if (!took) break;
  }

  return picked;
}
