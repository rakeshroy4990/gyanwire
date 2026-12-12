import { angleLabel, customerLine, moneyLine, moneyShort, offerLine, scoreBars, testLine } from '../services/ideaCards.js';

const EFFORT = { hours: 'A few hours', days: 'A few days', weeks: 'A few weeks' };

const URGENCY = {
  hours: { text: 'Act today', tone: 'hot' },
  days: { text: 'Act this week', tone: 'warm' },
  weeks: { text: 'This month', tone: 'calm' },
  evergreen: { text: 'Evergreen', tone: 'calm' },
};

const BARS = [
  ['demandEvidence', 'Demand'],
  ['urgency', 'Urgency'],
  ['competition', 'Headroom'],
  ['founderFit', 'Fit'],
];

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function effortText(buildEffort) {
  return EFFORT[buildEffort] || '';
}

export function urgencyBadge(idea) {
  return URGENCY[idea?.timeWindow?.urgency] || null;
}

/** 4-tile unit economics grid: Buyer / Price / Effort / Week-1 Gate. */
export function ideaChips(idea) {
  const gate = clean(idea?.validationTest?.successMetric);
  return [
    { key: 'for', label: 'Buyer', text: clean(idea?.customer?.who) || customerLine(idea) },
    { key: 'price', label: 'Price', text: moneyShort(idea) },
    { key: 'effort', label: 'Effort', text: effortText(idea?.buildEffort) },
    { key: 'gate', label: 'Week-1 Gate', text: gate },
  ].filter((chip) => chip.text);
}

/** Demand, Urgency, Headroom, Fit on a 1–5 scale with Verified/Est provenance. */
export function studioBars(idea) {
  const dims = Array.isArray(idea?.scores?.dimensions) ? idea.scores.dimensions : [];
  const byKey = Object.fromEntries(dims.map((dim) => [dim.key, dim]));
  const bars = BARS.map(([key, label]) => {
    const dim = byKey[key];
    const score = Number(dim?.score);
    if (!Number.isFinite(score) || score <= 0) return null;
    const assumed = Boolean(dim.assumed);
    return {
      key,
      label,
      score: Math.max(1, Math.min(5, Math.round(score))),
      assumed,
      tip: clean(dim.reason) + (assumed ? ' (Estimated)' : ' (Verified)'),
    };
  }).filter(Boolean);
  return bars.length ? bars : scoreBars(idea);
}

export function ideaDetails(idea) {
  const firstWeek = (Array.isArray(idea?.firstWeek) ? idea.firstWeek : []).map(clean).filter(Boolean);
  const risks = (Array.isArray(idea?.risks) ? idea.risks : []).map(clean).filter(Boolean);
  const test = idea?.validationTest
    ? { action: clean(idea.validationTest.action), metric: clean(idea.validationTest.successMetric) }
    : null;
  return {
    firstWeek,
    risks,
    test: test && (test.action || test.metric) ? test : null,
    money: moneyLine(idea),
    whyTheyPay: clean(idea?.whyTheyPay),
    product: clean(idea?.product),
  };
}

export function hasDetails(idea) {
  const d = ideaDetails(idea);
  return Boolean(d.firstWeek.length || d.risks.length || d.test || d.money || d.whyTheyPay);
}

/** Rows for the side-by-side compare table. */
export function compareRows(ideas) {
  const list = Array.isArray(ideas) ? ideas : [];
  const bar = (idea, key) => studioBars(idea).find((row) => row.key === key)?.score || 0;
  return [
    { key: 'type', label: 'Type', values: list.map((idea) => angleLabel(idea)) },
    { key: 'for', label: 'For', values: list.map((idea) => customerLine(idea)) },
    { key: 'offer', label: 'Offer', values: list.map((idea) => offerLine(idea)) },
    { key: 'price', label: 'Price', values: list.map((idea) => moneyShort(idea)) },
    { key: 'effort', label: 'Effort', values: list.map((idea) => effortText(idea?.buildEffort)) },
    { key: 'urgency', label: 'Window', values: list.map((idea) => urgencyBadge(idea)?.text || '') },
    { key: 'demand', label: 'Demand', bar: true, values: list.map((idea) => bar(idea, 'demandEvidence')) },
    { key: 'urgencyScore', label: 'Urgency', bar: true, values: list.map((idea) => bar(idea, 'urgency')) },
    { key: 'competition', label: 'Competition', bar: true, values: list.map((idea) => bar(idea, 'competition')) },
    { key: 'test', label: 'First test', values: list.map((idea) => testLine(idea)) },
  ].filter((row) => row.values.some((value) => value));
}
