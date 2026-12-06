import {
  LIMIT_ADD,
  LIMIT_CAP,
  MISSING_BENCH,
  UNDER_RATIO,
  WATCH_ACTIVE,
  WATCH_RATIO,
} from './thresholds.js';
import { SECTOR_IDS } from './universe.js';

export function sectorLimit(bench, profile = 'balanced') {
  const add = LIMIT_ADD[profile] ?? LIMIT_ADD.balanced;
  const cap = LIMIT_CAP[profile] ?? LIMIT_CAP.balanced;
  return Math.min(Math.max(1.5 * bench, bench + add), cap);
}

export function sectorStatus(weight, bench, profile = 'balanced') {
  const limit = sectorLimit(bench, profile);
  const active = weight - bench;
  const ratio = bench > 0 ? weight / bench : null;
  if (weight > limit + 1e-9) return { status: 'OVER', limit, active, ratio };
  if (weight <= 1e-12 && bench >= MISSING_BENCH) return { status: 'MISSING', limit, active, ratio };
  if (weight > 0 && ratio != null && ratio <= UNDER_RATIO) return { status: 'UNDER', limit, active, ratio };
  if (active >= WATCH_ACTIVE - 1e-12 || (ratio != null && ratio >= WATCH_RATIO)) {
    return { status: 'WATCH', limit, active, ratio };
  }
  if (weight <= 1e-12) return { status: 'ABSENT', limit, active, ratio };
  return { status: 'OK', limit, active, ratio };
}

export function buildSectors(rows, benchWeights, profile) {
  const buckets = new Map();
  for (const id of SECTOR_IDS) {
    buckets.set(id, { id, name: id, weight: 0, holdings: [], industries: new Map() });
  }
  const unclassified = { id: 'Unclassified', name: 'Unclassified', weight: 0, holdings: [], industries: new Map() };
  for (const row of rows) {
    const bucket = row.sector === 'Unclassified' ? unclassified : (buckets.get(row.sector) || unclassified);
    bucket.weight += row.weight;
    bucket.holdings.push(row);
    const industry = row.industry || 'Unspecified';
    const current = bucket.industries.get(industry) || { name: industry, weight: 0, symbols: [] };
    current.weight += row.weight;
    current.symbols.push(row.symbol);
    bucket.industries.set(industry, current);
  }
  const list = [...buckets.values(), unclassified]
    .map((bucket) => {
      const bench = benchWeights[bucket.id] || 0;
      const judged = sectorStatus(bucket.weight, bench, profile);
      return {
        id: bucket.id,
        name: bucket.name,
        weight: bucket.weight,
        bench,
        active: judged.active,
        ratio: judged.ratio,
        limit: judged.limit,
        status: judged.status,
        holdings: bucket.holdings.sort((a, b) => b.weight - a.weight),
        industries: [...bucket.industries.values()].sort((a, b) => b.weight - a.weight),
      };
    })
    .filter((sector) => sector.weight > 1e-12 || sector.status === 'MISSING')
    .sort((a, b) => b.weight - a.weight || b.bench - a.bench || a.name.localeCompare(b.name));

  const shareBase = list.map((sector) => ({ id: sector.id, weight: sector.weight, bench: sector.bench, active: sector.active }));
  const activeShare = 0.5 * shareBase.reduce((sum, sector) => sum + Math.abs(sector.active), 0);
  const hhi = shareBase.reduce((sum, sector) => sum + sector.weight ** 2, 0);
  return {
    sectors: list,
    activeShare,
    sectorHhi: hhi,
    effectiveSectors: hhi > 0 ? 1 / hhi : 0,
    top3: list.filter((sector) => sector.weight > 0).slice(0, 3),
  };
}
