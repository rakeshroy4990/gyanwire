import { describe, expect, it } from 'vitest';
import { newsCards, storyKind } from '../newsCards.js';

const facts = {
  rows: [
    { id: 'INFY', symbol: 'INFY', name: 'Infosys', weight: 0.22 },
    { id: 'TCS', symbol: 'TCS', name: 'Tata Consultancy', weight: 0.08 },
  ],
};

describe('storyKind', () => {
  it('classifies dividend ahead of a quarterly mention', () => {
    expect(storyKind('Infosys quarterly dividend declared')).toBe('dividend');
    expect(storyKind('TCS quarterly results beat estimates')).toBe('results');
    expect(storyKind('L&T bags order worth ₹1,000 crore')).toBe('order');
    expect(storyKind('Markets closed flat')).toBe('other');
  });
});

describe('newsCards', () => {
  it('names the holding, its share, and a lesson step', () => {
    const [card] = newsCards([
      { title: 'TCS wins a large contract', url: 'https://news.example/tcs', source: 'Mint' },
    ], facts);
    expect(card).toMatchObject({
      holding: 'TCS',
      weight: 0.08,
      kind: 'order',
      step: 'learn',
      stepLabel: 'Open the lesson',
      event: null,
    });
  });

  it('offers the calendar when a dividend story has an ex-date on file', () => {
    const [card] = newsCards(
      [{ title: 'INFY dividend record date set', source: 'Tickertape' }],
      facts,
      [{ symbol: 'INFY', kind: 'ex-dividend', date: '2026-12-20', label: 'Ex-dividend' }],
      '2026-12-01',
    );
    expect(card).toMatchObject({
      kind: 'dividend',
      step: 'calendar',
      stepLabel: 'Add this date to your calendar',
      event: { symbol: 'INFY', date: '2026-12-20' },
    });
  });

  it('leaves the share blank when the story names no holding', () => {
    const [card] = newsCards([{ title: 'Rupee steady' }], facts);
    expect(card.weight).toBeNull();
    expect(card.holding).toBe('');
    expect(card.step).toBe('learn');
  });
});
