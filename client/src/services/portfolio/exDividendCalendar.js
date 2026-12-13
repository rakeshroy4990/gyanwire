import { createEvents } from 'ics';

/** All-day calendar file for one ex-dividend date. `date` is YYYY-MM-DD. */
export function exDividendCalendar({ symbol, date, name } = {}) {
  const parts = String(date || '').split('-').map(Number);
  if (parts.length < 3 || parts.some((part) => !Number.isFinite(part))) {
    throw new Error('Ex-dividend date is missing.');
  }
  const [year, month, day] = parts;
  const who = String(name || symbol || 'Holding').trim();
  const ticker = String(symbol || who).trim();
  const { error, value } = createEvents([{
    title: `${ticker} ex-dividend`,
    description: `${who} goes ex-dividend on this date.`,
    start: [year, month, day],
    duration: { days: 1 },
    status: 'CONFIRMED',
  }]);
  if (error || !value) throw error || new Error('Could not build the calendar file.');
  return value;
}

export function downloadExDividendCalendar(event) {
  const text = exDividendCalendar(event);
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.symbol || 'holding'}-ex-dividend.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return text;
}
