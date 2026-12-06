import { CLUSTER_CORR } from './thresholds.js';

const CUT = Math.sqrt(0.5 * (1 - CLUSTER_CORR));

export function clustersFromCorrelation(symbols, matrix, weights = []) {
  const n = symbols.length;
  if (!n) return [];
  const distance = (left, right) => Math.sqrt(Math.max(0, 0.5 * (1 - matrix[left][right])));
  let groups = symbols.map((_, index) => [index]);
  const average = (left, right) => {
    let sum = 0;
    let count = 0;
    for (const i of left) {
      for (const j of right) {
        sum += distance(i, j);
        count += 1;
      }
    }
    return sum / count;
  };
  while (groups.length > 1) {
    let best = Infinity;
    let pair = [0, 1];
    for (let i = 0; i < groups.length; i += 1) {
      for (let j = i + 1; j < groups.length; j += 1) {
        const value = average(groups[i], groups[j]);
        if (value < best) {
          best = value;
          pair = [i, j];
        }
      }
    }
    if (best > CUT) break;
    const [i, j] = pair;
    const merged = groups[i].concat(groups[j]);
    groups = groups.filter((_, index) => index !== i && index !== j);
    groups.push(merged);
  }
  return groups.map((members, index) => {
    let corrSum = 0;
    let pairs = 0;
    for (let a = 0; a < members.length; a += 1) {
      for (let b = a + 1; b < members.length; b += 1) {
        corrSum += matrix[members[a]][members[b]];
        pairs += 1;
      }
    }
    return {
      id: `c${index + 1}`,
      weight: members.reduce((sum, member) => sum + (weights[member] || 0), 0),
      members: members.map((member) => symbols[member]),
      avgCorr: pairs ? corrSum / pairs : 1,
    };
  }).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
}
