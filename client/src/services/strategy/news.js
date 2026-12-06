const FUNDAMENTAL = /\b(results|profit|revenue|guidance|regulator|regulatory|merger|acquisition|acquires|ceo|cfo|resign|upgrade|downgrade|target|order win|contract)\b/i;
const PRICE_NOISE = /\b(gains|rally|profit booking|jumps|surges|slides|falls)\b/i;

const TIERS = [
  [/nse|bse|exchange filing|sebi/i, 1],
  [/mint|reuters|bloomberg|economic times|business standard|hindu business|moneycontrol/i, 1],
  [/tickertape|screener|trendlyne/i, 0.6],
];

export function sourceTier(source) {
  const text = String(source || '');
  for (const [pattern, tier] of TIERS) {
    if (pattern.test(text)) return tier;
  }
  return 0.3;
}

export function tagHeadline(story, asOf) {
  const title = String(story?.title || '');
  const fundamental = FUNDAMENTAL.test(title.replace(/profit booking/ig, ''));
  const noise = PRICE_NOISE.test(title);
  const materiality = !title || (noise && !fundamental) ? 0 : (fundamental ? 0.8 : 0.2);
  let polarity = 0;
  if (/\b(rises|rise|jumps|upgrade|profit|order win|beats)\b/i.test(title)) polarity = 1;
  if (/\b(falls|slips|downgrade|loss|resign|defaults|misses)\b/i.test(title)) polarity = -1;
  const age = ageDays(story?.publishedAt, asOf);
  return {
    title,
    source: story?.source || '',
    url: story?.url || '',
    eventType: eventType(title),
    materiality,
    polarity,
    sourceTier: sourceTier(story?.source),
    recency: age == null ? 1 : 0.5 ** (Math.max(0, age) / 14),
  };
}

export function newsSignal(stories, asOf) {
  if (!Array.isArray(stories)) return null;
  const tagged = dedupe(stories.map((story) => tagHeadline(story, asOf)).filter((row) => row.title));
  const signal = tagged.reduce((sum, row) => (
    sum + row.materiality * row.polarity * row.sourceTier * row.recency
  ), 0);
  return { signal, headlines: tagged };
}

function eventType(title) {
  if (/\b(results|profit|revenue)\b/i.test(title)) return 'results';
  if (/\bguidance\b/i.test(title)) return 'guidance';
  if (/\b(regulator|regulatory|sebi)\b/i.test(title)) return 'regulatory';
  if (/\b(merger|acquisition|acquires)\b/i.test(title)) return 'm&a';
  if (/\b(ceo|cfo|resign)\b/i.test(title)) return 'management';
  if (/\b(upgrade|downgrade|target)\b/i.test(title)) return 'rating';
  return 'other';
}

function dedupe(rows) {
  const kept = [];
  for (const row of rows) {
    const tokens = new Set(normalize(row.title));
    const duplicate = kept.some((other) => overlap(tokens, new Set(normalize(other.title))) >= 0.8);
    if (!duplicate) kept.push(row);
  }
  return kept;
}

function normalize(title) {
  return String(title).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2);
}

function overlap(left, right) {
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

function ageDays(date, asOf) {
  if (!date || !asOf) return null;
  const then = new Date(date);
  const now = new Date(asOf);
  if (Number.isNaN(then.getTime()) || Number.isNaN(now.getTime())) return null;
  return (now.getTime() - then.getTime()) / 86400000;
}
