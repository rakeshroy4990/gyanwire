/**
 * The one step on Overview. An ex-dividend date this week replaces the health step.
 * `events` are already limited to the next 7 days by the insights engine.
 */
export function pickOverviewStep({ events = [], cards = [] } = {}) {
  const ex = (events || []).find((event) => event?.kind === 'ex-dividend');
  if (ex) {
    return {
      kind: 'calendar',
      title: 'Add this date to your calendar',
      body: `${ex.symbol} · ${ex.label || 'Ex-dividend'} · ${ex.date}`,
      event: ex,
    };
  }
  const card = (cards || [])[0];
  if (!card) return null;
  return {
    kind: card.kind || 'next',
    title: card.title,
    body: card.body,
    event: null,
  };
}
