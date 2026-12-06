import { topSentence } from './names.js';
import { SHOCK_COST } from './thresholds.js';

export function headline({ count, names, coverage, grade, topSector }) {
  if (!count) return 'No holding has come back yet.';
  const top = topSentence(names, count);
  if (coverage < 0.9) {
    return `Sector coverage is ${Math.round(coverage * 100)}%, so the grade is withheld. ${top}`;
  }
  return `${gradeLead(grade, topSector)} ${top}`;
}

function gradeLead(grade, topSector) {
  if (grade === 'Well diversified') return 'The book is spread across names and sectors.';
  if (grade === 'Reasonable, some tilts') {
    return topSector
      ? `Reasonable overall, with a tilt toward ${topSector}.`
      : 'Reasonable overall, with a few tilts.';
  }
  if (grade === 'Concentrated') {
    return topSector
      ? `The book is concentrated, led by ${topSector}.`
      : 'The book is concentrated.';
  }
  return topSector
    ? `The book is highly concentrated in ${topSector}.`
    : 'The book is highly concentrated.';
}

export function sectorVerdict(sector, { deliberate = false, portfolioValue = 0, evidence = false } = {}) {
  const pct = Math.round(sector.weight * 100);
  const points = Math.abs(sector.active * 100);
  const pp = points >= 10 ? String(Math.round(points)) : trimNumber(points);
  const direction = sector.active >= 0 ? 'above' : 'below';
  const sentences = [
    `${sector.name} is ${pct}% of your portfolio, ${pp} percentage points ${direction} the benchmark.`,
  ];
  if (sector.status === 'OVER') {
    sentences.push(`That is above the ${Math.round(sector.limit * 100)}% limit for this risk profile.`);
  } else if (sector.status === 'MISSING') {
    sentences.push('The benchmark holds this sector and the portfolio does not.');
  } else if (sector.status === 'UNDER') {
    sentences.push('The weight is under half the benchmark weight.');
  } else if (sector.status === 'WATCH') {
    sentences.push('The tilt is inside the limit and large enough to review.');
  }
  if (deliberate) {
    sentences.push('You marked this tilt as intentional, so the score penalty is halved.');
    if (!evidence) {
      sentences.push('Earnings growth and valuation are not on file, so this deliberate tilt has no fundamental support here.');
    }
  }
  if ((sector.status === 'OVER' || (sector.status === 'WATCH' && sector.active > 0)) && portfolioValue > 0) {
    const cost = sector.weight * SHOCK_COST * portfolioValue;
    sentences.push(`A 15% drop in this sector would cost about ${inr(cost)}. This is a uniform shock, not a forecast.`);
  }
  return {
    text: sentences.join(' '),
    deliberate,
    decision: decisionFor(sector.status, deliberate),
    checks: checksFor(sector),
  };
}

function decisionFor(status, deliberate) {
  if (status === 'OVER' && !deliberate) return 'Trim';
  if (status === 'MISSING') return 'Start';
  if (status === 'UNDER') return 'Add';
  return 'Hold';
}

function checksFor(sector) {
  const checks = [];
  if (sector.status === 'OVER' || sector.status === 'WATCH') {
    checks.push('Which names inside the sector you would review first, and whether the tilt is intentional.');
  }
  if (sector.status === 'MISSING' || sector.status === 'UNDER') {
    checks.push('Whether a sector index fund is a cleaner first step than a single stock.');
  }
  const themes = new Set(sector.holdings.flatMap((row) => row.themes || []));
  if (themes.has('rate-sensitive')) checks.push('What a move in interest rates would do to these holdings.');
  if (themes.has('export/USD earner')) checks.push('What a weaker rupee or a slower US spending cycle would change.');
  if (themes.has('government/PSU')) checks.push('Whether the same policy or PSU event hits more than one name.');
  if (themes.has('crude-input') || themes.has('crude-beneficiary')) checks.push('How a crude move would land on this sector.');
  if (!checks.length) checks.push('Whether the weight still matches the reason you hold it.');
  return checks;
}

export function inr(value) {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}₹${Math.abs(rounded).toLocaleString('en-IN')}`;
}

function trimNumber(value) {
  return String(Math.round(value * 10) / 10);
}
