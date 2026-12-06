import { GROUP_FLAG } from './thresholds.js';

export function groupExposure(rows) {
  const groups = new Map();
  const caps = new Map();
  let capKnown = 0;
  for (const row of rows) {
    if (row.group) {
      const bucket = groups.get(row.group) || { name: row.group, weight: 0, symbols: [] };
      bucket.weight += row.weight;
      bucket.symbols.push(row.symbol);
      groups.set(row.group, bucket);
    }
    const cap = row.cap || 'unclassified';
    caps.set(cap, (caps.get(cap) || 0) + row.weight);
    if (row.cap) capKnown += row.weight;
  }
  const list = [...groups.values()]
    .map((group) => ({ ...group, flag: group.weight >= GROUP_FLAG - 1e-12 }))
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  const capBuckets = [...caps.entries()]
    .map(([name, weight]) => ({ name, weight }))
    .sort((a, b) => b.weight - a.weight);
  const small = (caps.get('small') || 0) + (caps.get('micro') || 0);
  return {
    groups: list,
    capBuckets,
    capKnown,
    smallShare: capKnown >= 0.8 ? small : null,
    maxGroup: list[0]?.weight || 0,
  };
}
