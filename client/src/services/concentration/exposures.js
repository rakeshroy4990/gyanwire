/** Ordinary least squares with an intercept. `factors` is an array of series aligned with `target`. */
export function regress(target, factors) {
  const t = target.length;
  const k = factors.length;
  const columns = [Array(t).fill(1), ...factors];
  const width = k + 1;
  const xtx = Array.from({ length: width }, () => Array(width).fill(0));
  const xty = Array(width).fill(0);
  for (let time = 0; time < t; time += 1) {
    for (let i = 0; i < width; i += 1) {
      xty[i] += columns[i][time] * target[time];
      for (let j = i; j < width; j += 1) xtx[i][j] += columns[i][time] * columns[j][time];
    }
  }
  for (let i = 0; i < width; i += 1) {
    for (let j = 0; j < i; j += 1) xtx[i][j] = xtx[j][i];
  }
  const beta = solve(xtx, xty);
  if (!beta) return null;
  return { intercept: beta[0], betas: beta.slice(1) };
}

function solve(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const scale = a[col][col];
    for (let j = col; j <= n; j += 1) a[col][j] /= scale;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j <= n; j += 1) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row[n]);
}

export function factorExposures(rows, stockReturns, factorSeries) {
  if (!stockReturns || !factorSeries?.names?.length) return null;
  const names = factorSeries.names;
  const totals = names.map(() => 0);
  let covered = 0;
  for (const row of rows) {
    const series = stockReturns[row.symbol];
    if (!series) continue;
    const fit = regress(series, factorSeries.series);
    if (!fit) continue;
    covered += row.weight;
    fit.betas.forEach((beta, index) => {
      totals[index] += row.weight * beta;
    });
  }
  if (!covered) return null;
  return {
    covered,
    factors: names.map((name, index) => ({ name, beta: totals[index] })),
  };
}

export function styleScores(rows, fundamentals, benchmark) {
  if (!fundamentals || !benchmark) return null;
  const keys = ['value', 'quality', 'growth', 'momentum', 'lowVol', 'dividendYield', 'size'];
  const scores = [];
  for (const key of keys) {
    let weighted = 0;
    let covered = 0;
    for (const row of rows) {
      const value = fundamentals[row.symbol]?.[key];
      if (value == null || !Number.isFinite(value)) continue;
      weighted += row.weight * value;
      covered += row.weight;
    }
    const bench = benchmark[key];
    if (!covered || bench == null || !Number.isFinite(bench.mean) || !bench.std) continue;
    const portfolio = weighted / covered;
    scores.push({
      key,
      z: (portfolio - bench.mean) / bench.std,
      covered,
    });
  }
  return scores.length ? scores : null;
}

export function themeWeights(rows) {
  const totals = new Map();
  for (const row of rows) {
    for (const theme of row.themes || []) {
      totals.set(theme, (totals.get(theme) || 0) + row.weight);
    }
  }
  return [...totals.entries()]
    .map(([name, weight]) => ({ name, weight }))
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
}
