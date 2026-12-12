import { isGitHubFinding } from '../services/githubFinding.js';
import { badgeLabel, coverageLabel } from '../services/newsBadges.js';
import { isRejectedStory } from './rejectedStories.js';

export const SIGNAL_LABELS = {
  launch: 'Launch',
  funding: 'Funding',
  approval: 'Approval',
  regulation: 'Regulation',
  pricing: 'Price',
  shortage: 'Shortage',
  research: 'Research',
  opinion: 'Opinion',
  fyi: 'FYI',
  stars: 'Stars',
  tool: 'Tool',
  tech: 'Tech',
};

const SIGNAL_ALIASES = {
  money: 'funding',
  rule: 'regulation',
  pain: 'shortage',
  price: 'pricing',
  offer: 'launch',
  forks: 'stars',
  updated: 'tool',
};

const WORTH_SIGNALS = new Set(['launch', 'funding', 'approval', 'regulation', 'pricing', 'shortage', 'stars', 'tool', 'tech']);
const BADGE_ORDER = ['must_know', 'trending', 'business_ready'];

export function normalizeSignal(signal) {
  const key = String(signal || '').trim().toLowerCase();
  return SIGNAL_ALIASES[key] || key;
}

export function signalLabel(signal) {
  return SIGNAL_LABELS[normalizeSignal(signal)] || '';
}

export function worthIdea(item) {
  if (!item) return false;
  if (isRejectedStory(item?.url)) return false;
  if (item?.weakSignal === true) return false;
  if (typeof item?.worthIdea === 'boolean') return item.worthIdea;
  if (isGitHubFinding(item)) return true;
  return WORTH_SIGNALS.has(normalizeSignal(item?.signalType));
}

export function opportunityScore(item) {
  const raw = item?.opportunityScore ?? item?.impactBusiness ?? item?.score;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(1, Math.min(100, Math.round(n)));
}

const TEMPLATE_WHY = [
  /could pay for a setup checklist/i,
  /could pay for a watchlist/i,
  /could pay for a plain-language checklist/i,
  /could pay for a one-page brief/i,
  /could pay for a simple price tracker/i,
  /could pay for a substitute and stock alert/i,
  /as the base for a product/i,
  /^news only\b/i,
  /opportunity to build or cover/i,
  /^why it's here:/i,
];

/** True when the sentence is a stock buyer line, not a person named in the story. */
export function isTemplateWhy(text) {
  const line = String(text || '').trim();
  if (!line) return true;
  return TEMPLATE_WHY.some((pattern) => pattern.test(line));
}

/** One buyer sentence, or nothing when the feed only has a template. */
export function whyLine(item) {
  const text = String(item?.buyerShift || item?.why || item?.whyIdea || item?.relevanceReason || '').trim();
  if (!text || isTemplateWhy(text)) return '';
  return text;
}

export function articleDate(item) {
  if (item?.ageLabel) return item.ageLabel;
  if (item?.publishedLabel) return item.publishedLabel;
  if (!item?.publishedAt) return '';
  const parsed = new Date(item.publishedAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** One badge at most, strongest first, so the meta row stays one line. */
export function leadBadge(item) {
  const badges = Array.isArray(item?.badges) ? item.badges : [];
  const key = BADGE_ORDER.find((b) => badges.includes(b));
  return key ? { key, label: badgeLabel(key) } : null;
}

/** The single meta line under the signal: age, outlet, coverage, country, flags. */
export function metaItems(item, { showCountry = true } = {}) {
  const out = [];
  const date = articleDate(item);
  if (date) out.push({ text: date });
  const source = item?.source || item?.host;
  if (source) out.push({ text: source });
  const coverage = coverageLabel(item);
  if (coverage) out.push({ text: coverage });
  if (showCountry && item?.countryName) out.push({ text: item.countryName });
  if (item?.sample) out.push({ text: 'Sample data', accent: true });
  if (item?.weakSignal) out.push({ text: 'Weak signal' });
  return out;
}

export function itemKey(item) {
  return String(item?.id || item?.url || '');
}
