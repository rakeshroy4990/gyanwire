const DIVIDEND = /\b(dividend|ex-dividend|ex dividend|record date)\b/i;
const RESULTS = /\b(results|quarterly|quarter|profit|guidance|merger|acquisition|downgrade|upgrade)\b/i;
const ORDER = /\b(order win|wins order|bags order|contract awarded|order|contract|capex|expansion)\b/i;

export function storyKind(title) {
  const text = String(title || '');
  if (DIVIDEND.test(text)) return 'dividend';
  if (RESULTS.test(text)) return 'results';
  if (ORDER.test(text)) return 'order';
  return 'other';
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentions(story, row) {
  const hay = `${story?.title || ''} ${story?.summary || ''} ${story?.why || ''} ${story?.description || ''}`;
  const symbol = String(row?.symbol || '').toUpperCase();
  if (symbol.length >= 2 && new RegExp(`\\b${escapeRegExp(symbol)}\\b`, 'i').test(hay)) return true;
  const name = String(row?.name || '').trim();
  return name.length >= 4 && hay.toLowerCase().includes(name.toLowerCase());
}

function holdingFor(story, rows) {
  const hits = (rows || []).filter((row) => mentions(story, row));
  hits.sort((a, b) => (b.weight || 0) - (a.weight || 0));
  return hits[0] || null;
}

function exDate(symbol, events) {
  return (events || []).find((event) => (
    String(event?.symbol || '').toUpperCase() === String(symbol || '').toUpperCase()
    && event?.kind === 'ex-dividend'
    && event?.date
  )) || null;
}

/** One news card: which holding it touches, what kind of story, and the single next step. */
export function newsCards(stories, facts, events = [], today = new Date().toISOString().slice(0,10)) {
  return (stories || []).map((story) => {
    const row = holdingFor(story, facts?.rows);
    const kind = storyKind(story?.title);
    const event = kind === 'dividend' && row ? exDate(row.symbol || row.id, events.filter(event => event.date >= today)) : null;
    return {
      title: story?.title || '',
      url: story?.url || '',
      summary: story?.summary || '',
      source: story?.source || '',
      publishedAt: story?.publishedAt || '',
      kind,
      holding: row?.symbol || row?.name || '',
      holdingId: row?.id || '',
      weight: row?.weight ?? null,
      step: event ? 'calendar' : 'learn',
      stepLabel: event ? 'Add this date to your calendar' : 'Open the lesson',
      event,
    };
  });
}
