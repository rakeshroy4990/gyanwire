import { describe, expect, it } from 'vitest';
import { exDividendCalendar } from '../exDividendCalendar.js';
import { pickOverviewStep } from '../overviewStep.js';

describe('pickOverviewStep', () => {
  const cards = [
    { kind: 'pause', title: 'Stop adding to INFY', body: 'Hold what you have.' },
    { kind: 'spread', title: 'Put new money into 2 more holdings', body: 'Room for fresh investment.' },
  ];

  it('uses the first health step when no ex-date is due', () => {
    expect(pickOverviewStep({ events: [], cards })).toMatchObject({
      kind: 'pause',
      title: 'Stop adding to INFY',
      event: null,
    });
  });

  it('switches the step to the calendar when an ex-dividend date is this week', () => {
    const step = pickOverviewStep({
      cards,
      events: [
        { symbol: 'TCS', kind: 'results', date: '2026-12-18', label: 'Results' },
        { symbol: 'INFY', kind: 'ex-dividend', date: '2026-12-20', label: 'Ex-dividend' },
      ],
    });
    expect(step).toMatchObject({
      kind: 'calendar',
      title: 'Add this date to your calendar',
      event: { symbol: 'INFY', date: '2026-12-20' },
    });
  });

  it('returns null when there is no step and no date', () => {
    expect(pickOverviewStep({ events: [], cards: [] })).toBeNull();
  });
});

describe('exDividendCalendar', () => {
  it('builds an all-day calendar file for the ex-date', () => {
    const text = exDividendCalendar({ symbol: 'INFY', name: 'Infosys', date: '2026-12-20' });
    expect(text).toContain('SUMMARY:INFY ex-dividend');
    expect(text).toContain('DTSTART;VALUE=DATE:20261220');
    expect(text).toContain('Infosys');
  });
});
