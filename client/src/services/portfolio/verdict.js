import { biggestLeverText } from './leverage.js';
import { percentText } from './metrics.js';
import { scoreTone } from './score.js';
import { THRESHOLDS as T } from './thresholds.js';

function strip(text) {
  return String(text || '').replace(/\.$/, '').trim();
}

function averageBeta(measured) {
  const rows = measured.rows.filter((row) => row.beta != null && row.value > 0);
  const covered = rows.reduce((total, row) => total + row.value, 0);
  if (!covered) return null;
  return rows.reduce((total, row) => total + row.value * row.beta, 0) / covered;
}

function styleChip(measured) {
  const beta = averageBeta(measured);
  if (beta == null) return '';
  if (beta >= 1.1) return 'Growth';
  if (beta <= 0.9) return 'Defensive';
  return 'Balanced';
}

function riskChip(measured) {
  if (!measured.holdings) return '';
  const beta = averageBeta(measured);
  const topSector = measured.sectorWeights[0]?.weight || 0;
  const high = measured.maxWeight >= T.SINGLE_STOCK_WARN
    || topSector >= T.SECTOR_HIGH
    || (beta != null && beta >= 1.3);
  const moderate = measured.maxWeight > T.SINGLE_STOCK_OK
    || topSector >= T.SECTOR_WARN
    || (beta != null && beta >= 1.05);
  if (high) return 'High risk';
  if (moderate) return 'Moderate risk';
  return 'Low risk';
}

function riskBasis(measured) {
  const beta = averageBeta(measured);
  const top = measured.sectorWeights[0];
  const parts = [];
  if (measured.maxWeight != null) parts.push(`largest holding ${percentText(measured.maxWeight)}`);
  if (top) parts.push(`${top.name} ${percentText(top.weight)}`);
  if (beta != null) parts.push(`beta ${beta.toFixed(2)}`);
  return parts.join(', ');
}

export function buildVerdict({ good = [], bad = [], score = null, measured = null, roadmap = null } = {}) {
  if (!measured?.holdings) {
    return { headline: 'No holdings to read yet.', tone: 'mixed', chips: [], riskBasis: '' };
  }
  const strength = strip(good[0]?.text);
  const issue = strip(bad[0]?.text);
  let headline = 'Not enough priced holdings to judge the book.';
  const total = score?.total;
  const diagnosisPath = measured
    ? biggestLeverText(measured, { news: measured.news || [], scoreDelta: roadmap?.scoreDelta || {} })
    : '';
  const lever = diagnosisPath || roadmap?.steps?.[0]?.text;
  if (total != null && total < T.SCORE_GOOD) {
    const gap = T.SCORE_GOOD - total;
    const path = lever
      ? (diagnosisPath ? lever : `Biggest lever: ${lever}`)
      : 'No step inside this book reaches the next rung without fresh money or a price change.';
    headline = `Health ${total}: ${gap} ${gap === 1 ? 'point' : 'points'} from Good. ${path}`;
  } else if (strength && issue) headline = `${strength}, but ${issue}.`;
  else if (strength) headline = `Healthy and balanced: ${strength}.`;
  else if (issue) headline = `${issue}.`;
  const tone = scoreTone(total);
  const chips = [];
  const style = styleChip(measured);
  if (style) chips.push(style);
  const risk = riskChip(measured);
  if (risk) chips.push(risk);
  if (score) chips.push(`Health ${score.total}`);
  return { headline, tone, chips, riskBasis: riskBasis(measured) };
}
