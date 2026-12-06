/** Ledoit-Wolf shrinkage toward a scaled identity. Sample covariance uses 1/T, matching the usual estimator. */
export function ledoitWolf(returns) {
  const t = returns.length;
  const n = returns[0].length;
  const mean = Array(n).fill(0);
  for (const row of returns) {
    for (let i = 0; i < n; i += 1) mean[i] += row[i];
  }
  for (let i = 0; i < n; i += 1) mean[i] /= t;
  const centered = returns.map((row) => row.map((value, index) => value - mean[index]));
  const emp = Array.from({ length: n }, () => Array(n).fill(0));
  for (const row of centered) {
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) emp[i][j] += row[i] * row[j];
    }
  }
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) emp[i][j] /= t;
  }
  const mu = emp.reduce((sum, row, index) => sum + row[index], 0) / n;
  let delta = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const shifted = emp[i][j] - (i === j ? mu : 0);
      delta += shifted * shifted;
    }
  }
  delta /= n;
  let betaSum = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      let dot = 0;
      for (let time = 0; time < t; time += 1) dot += (centered[time][i] ** 2) * (centered[time][j] ** 2);
      betaSum += dot / t - emp[i][j] ** 2;
    }
  }
  const beta = betaSum / (n * t);
  const shrinkage = delta === 0 ? 0 : Math.min(1, Math.max(0, Math.min(beta, delta) / delta));
  const covariance = emp.map((row, i) => row.map((value, j) => (
    (1 - shrinkage) * value + (i === j ? shrinkage * mu : 0)
  )));
  return { covariance, shrinkage, mu };
}

export function correlationFromCovariance(covariance) {
  const n = covariance.length;
  const matrix = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const scale = Math.sqrt(covariance[i][i] * covariance[j][j]);
      matrix[i][j] = scale > 0 ? covariance[i][j] / scale : (i === j ? 1 : 0);
    }
  }
  return matrix;
}

export function riskShares(weights, covariance) {
  const n = weights.length;
  const sigmaW = Array(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) sigmaW[i] += covariance[i][j] * weights[j];
  }
  let variance = 0;
  for (let i = 0; i < n; i += 1) variance += weights[i] * sigmaW[i];
  if (variance <= 0) return weights.map(() => 0);
  return weights.map((weight, index) => (weight * sigmaW[index]) / variance);
}

/** Jacobi eigenvalues of a symmetric matrix, largest first. */
export function eigenvalues(matrix) {
  const n = matrix.length;
  const a = matrix.map((row) => row.slice());
  for (let sweep = 0; sweep < 40; sweep += 1) {
    let changed = false;
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-12) continue;
        changed = true;
        const tau = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const root = Math.sqrt(1 + tau * tau);
        const t = Math.sign(tau || 1) / (Math.abs(tau) + root);
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;
        const app = a[p][p];
        const aqq = a[q][q];
        const apq = a[p][q];
        a[p][p] = app - t * apq;
        a[q][q] = aqq + t * apq;
        a[p][q] = 0;
        a[q][p] = 0;
        for (let k = 0; k < n; k += 1) {
          if (k === p || k === q) continue;
          const aik = a[p][k];
          const aqk = a[q][k];
          a[p][k] = c * aik - s * aqk;
          a[k][p] = a[p][k];
          a[q][k] = s * aik + c * aqk;
          a[k][q] = a[q][k];
        }
      }
    }
    if (!changed) break;
  }
  return a.map((row, index) => row[index]).sort((left, right) => right - left);
}

export function effectiveBets(covariance) {
  const values = eigenvalues(covariance).filter((value) => value > 1e-12);
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total) return { count: 0, participation: 0 };
  let running = 0;
  let count = 0;
  for (const value of values) {
    running += value;
    count += 1;
    if (running >= 0.8 * total - 1e-12) break;
  }
  const shares = values.map((value) => value / total);
  const participation = 1 / shares.reduce((sum, share) => sum + share ** 2, 0);
  return { count, participation };
}
