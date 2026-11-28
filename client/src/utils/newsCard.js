import { isGitHubFinding } from '../services/githubFinding.js';
import { badgeLabel, coverageLabel } from '../services/newsBadges.js';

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

const WORTH_SIGNALS = new Set(['launch', 'funding', 'approval', 'regulation', 'pricing', 'shortage', 'stars', 'tool', 'tech']);
const BADGE_ORDER = ['must_know', 'trending', 'business_ready'];

export function signalLabel(signal) {
  return SIGNAL_LABELS[String(signal || '').toLowerCase()] || '';
}

export function worthIdea(item) {
  if (typeof item?.worthIdea === 'boolean') return item.worthIdea;
  if (isGitHubFinding(item)) return true;
  return WORTH_SIGNALS.has(String(item?.signalType || '').toLowerCase());
}

export function whyLine(item) {
  return String(item?.relevanceReason || item?.whyIdea || item?.why || item?.description || '').trim();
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
