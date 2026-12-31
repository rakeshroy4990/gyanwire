const BRIEF_FIELDS = [
  ['target', 'Target'],
  ['high', 'High target'],
  ['low', 'Low target'],
  ['median', 'Median target'],
  ['consensus', 'Consensus'],
  ['analysts', 'Analysts'],
  ['sector', 'Sector'],
];

function present(value) {
  return value != null && String(value).trim() !== '';
}

/** Share steps open website-backed detail. Fund steps stay on Learn. */
export function holdingStepTo(row, { book, routes } = {}) {
  if (book === 'funds') {
    return { name: routes.learn, query: { fund: row.id } };
  }
  return { name: routes.analyst, params: { symbol: row.symbol }, ...(row.exchange ? {query:{exchange:row.exchange, ...(row.isin ? {isin:row.isin} : {})}} : {}) };
}

/** Share Step copy. Funds keep the book-fact verb. */
export function shareStepLabel() {
  return 'What analysts has to say?';
}

function noteRow(row) {
  if (!row || typeof row !== 'object') return null;
  const name = String(row.name || row.broker || '').trim();
  const heading = String(row.heading || row.title || '').trim();
  if (!name && !heading) return null;
  const next = {};
  if (name) next.name = name;
  if (heading) next.heading = heading;
  if (present(row.stance)) next.stance = String(row.stance).trim();
  if (present(row.target)) next.target = String(row.target).trim();
  if (present(row.date)) next.date = String(row.date).trim();
  if (present(row.url)) next.url = String(row.url).trim();
  return next;
}

function asDay(value) {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) return '';
  return new Date(parsed).toISOString().slice(0, 10);
}

function cutoffDay(today, { months = 0, days = 0 } = {}) {
  const stamp = asDay(today) || new Date().toISOString().slice(0, 10);
  const date = new Date(`${stamp}T00:00:00Z`);
  if (months) date.setUTCMonth(date.getUTCMonth() - months);
  if (days) date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function recentEnough(day, cutoff) {
  return Boolean(day) && day >= cutoff;
}

/** Every published house note from the last twelve months. Falls back to the latest call per house. */
export function analystNotes(brief, today) {
  if (!brief || typeof brief !== 'object') return [];
  const cutoff = cutoffDay(today, { months: 12 });
  const notes = Array.isArray(brief.notes) ? brief.notes.map(noteRow).filter(Boolean) : [];
  const recentNotes = notes.filter((row) => recentEnough(asDay(row.date), cutoff));
  if (recentNotes.length) return recentNotes;
  return (Array.isArray(brief.calls) ? brief.calls : [])
    .map(noteRow)
    .filter(Boolean)
    .filter((row) => recentEnough(asDay(row.date), cutoff));
}

/** Headlines from the last thirty days. A missing timestamp is dropped so a saved brief cannot keep old news. */
export function recentStories(stories, today) {
  const cutoff = cutoffDay(today, { days: 30 });
  return (Array.isArray(stories) ? stories : [])
    .filter((row) => row?.title)
    .filter((row) => recentEnough(asDay(row.publishedAt), cutoff));
}

function houseKey(name) {
  return String(name || '').toLowerCase().replace(/\s+/g, '');
}

/** Latest note per house, with that house's older notes kept underneath. */
export function analystHouses(notes) {
  const houses = [];
  const index = new Map();
  for (const note of notes || []) {
    const name = String(note?.name || '').trim();
    if (!name) continue;
    const key = houseKey(name);
    const kept = index.get(key);
    if (!kept) {
      const house = { name, latest: note, earlier: [] };
      index.set(key, house);
      houses.push(house);
      continue;
    }
    kept.earlier.push(note);
  }
  return houses;
}

function ratingCount(value) {
  const amount = Number(String(value || '').replace(/,/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function ratingBucket(name) {
  const key = String(name || '').toLowerCase().replace(/[-_]/g, ' ');
  if (/\b(buy|outperform|overweight|accumulate)\b/.test(key)) return 'buy';
  if (/\b(sell|underperform|underweight|reduce)\b/.test(key)) return 'sell';
  if (/\b(hold|neutral|equal weight)\b/.test(key)) return 'hold';
  return '';
}

/** Published rating counts folded into buy, hold, and sell. */
export function ratingMix(ratings) {
  const mix = { buy: 0, hold: 0, sell: 0, total: 0 };
  for (const row of ratings || []) {
    const bucket = ratingBucket(row?.name);
    const count = ratingCount(row?.value);
    if (!bucket || !count) continue;
    mix[bucket] += count;
    mix.total += count;
  }
  return mix;
}

/** Drop stale house rows and headlines. Published consensus figures stay, because they come from the current forecast pages. */
export function currentBrief(brief, today) {
  if (!brief || typeof brief !== 'object') return brief;
  const notes = analystNotes(brief, today);
  const stories = recentStories(brief.stories, today);
  const calls = (Array.isArray(brief.calls) ? brief.calls : [])
    .map(noteRow)
    .filter(Boolean)
    .filter((row) => recentEnough(asDay(row.date), cutoffDay(today, { months: 12 })));
  return { ...brief, notes, calls, stories };
}

/** Published figures from Tickertape, Moneycontrol, and StockAnalysis. */
export function briefDetailRows(brief, today) {
  const row = currentBrief(brief, today);
  if (!row || typeof row !== 'object') return [];
  const rows = [];
  for (const [key, label] of BRIEF_FIELDS) {
    if (!present(row[key])) continue;
    rows.push({ label, value: String(row[key]).trim() });
  }
  return rows;
}
