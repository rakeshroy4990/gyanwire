import { describe, expect, it } from 'vitest';
import { analystHouses, analystNotes, briefDetailRows, holdingStepTo, ratingMix, recentStories, shareStepLabel } from '../holdingStep.js';

const KITE = {
  learn: 'kite-learn',
  news: 'kite-news',
  analyst: 'kite-analyst',
};

describe('holdingStepTo', () => {
  it('opens share step detail on the analyst route, not Learn or News', () => {
    expect(holdingStepTo(
      { symbol: 'YESBANK', step: 'learn' },
      { book: 'shares', routes: KITE },
    )).toEqual({ name: 'kite-analyst', params: { symbol: 'YESBANK' } });

    expect(holdingStepTo(
      { symbol: 'CAMS', step: 'news' },
      { book: 'shares', routes: KITE },
    )).toEqual({ name: 'kite-analyst', params: { symbol: 'CAMS' } });
  });

  it('labels a share step as the analyst question', () => {
    expect(shareStepLabel()).toBe('What analysts has to say?');
  });

  it('keeps a fund step on Learn for that fund', () => {
    expect(holdingStepTo(
      { id: 'M_FUND', step: 'learn' },
      { book: 'funds', routes: KITE },
    )).toEqual({ name: 'kite-learn', query: { fund: 'M_FUND' } });
  });
});

describe('briefDetailRows', () => {
  it('reads published targets and consensus from the website brief', () => {
    expect(briefDetailRows({
      target: '22.5',
      high: '28',
      low: '16',
      median: '21',
      consensus: 'Hold',
      analysts: '18',
      sector: 'Banks',
    })).toEqual([
      { label: 'Target', value: '22.5' },
      { label: 'High target', value: '28' },
      { label: 'Low target', value: '16' },
      { label: 'Median target', value: '21' },
      { label: 'Consensus', value: 'Hold' },
      { label: 'Analysts', value: '18' },
      { label: 'Sector', value: 'Banks' },
    ]);
  });

  it('returns no rows when the websites sent nothing usable', () => {
    expect(briefDetailRows({ target: '', consensus: '', stories: [] })).toEqual([]);
    expect(briefDetailRows(null)).toEqual([]);
  });
});

describe('analystNotes', () => {
  it('keeps every published house note, including the heading and research link', () => {
    expect(analystNotes({
      notes: [
        {
          name: 'ICICI Securities',
          heading: 'Buy HDFC Bank; target of Rs 920: ICICI Securities',
          stance: 'Buy',
          target: '920',
          date: '2026-10-18',
          url: 'https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-icici.pdf',
        },
        {
          name: 'ICICI Securities',
          heading: 'Buy HDFC Bank; target of Rs 900: ICICI Securities',
          stance: 'Buy',
          target: '900',
          date: '2026-10-04',
          url: 'https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-icici-old.pdf',
        },
      ],
      calls: [{ name: 'ICICI Securities', stance: 'Buy', target: '920' }],
    })).toEqual([
      {
        name: 'ICICI Securities',
        heading: 'Buy HDFC Bank; target of Rs 920: ICICI Securities',
        stance: 'Buy',
        target: '920',
        date: '2026-10-18',
        url: 'https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-icici.pdf',
      },
      {
        name: 'ICICI Securities',
        heading: 'Buy HDFC Bank; target of Rs 900: ICICI Securities',
        stance: 'Buy',
        target: '900',
        date: '2026-10-04',
        url: 'https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-icici-old.pdf',
      },
    ]);
  });

  it('falls back to the latest house calls when notes are missing', () => {
    expect(analystNotes({
      calls: [{ name: 'Motilal Oswal', stance: 'Buy', target: '1300', date: '2026-10-24' }],
    })).toEqual([
      { name: 'Motilal Oswal', stance: 'Buy', target: '1300', date: '2026-10-24' },
    ]);
  });

  it('groups house notes so the latest call is first and older notes stay with that house', () => {
    expect(analystHouses([
      { name: 'ICICI Securities', stance: 'Buy', target: '920', date: '2026-10-18', url: 'https://example.com/new.pdf' },
      { name: 'Emkay Global Financial Services', stance: 'Buy', target: '1050', date: '2026-10-18' },
      { name: 'ICICI Securities', stance: 'Buy', target: '900', date: '2026-10-04', url: 'https://example.com/old.pdf' },
    ])).toEqual([
      {
        name: 'ICICI Securities',
        latest: { name: 'ICICI Securities', stance: 'Buy', target: '920', date: '2026-10-18', url: 'https://example.com/new.pdf' },
        earlier: [{ name: 'ICICI Securities', stance: 'Buy', target: '900', date: '2026-10-04', url: 'https://example.com/old.pdf' }],
      },
      {
        name: 'Emkay Global Financial Services',
        latest: { name: 'Emkay Global Financial Services', stance: 'Buy', target: '1050', date: '2026-10-18' },
        earlier: [],
      },
    ]);
  });

  it('drops house notes older than twelve months so pre-split targets stay off the page', () => {
    expect(analystNotes({
      notes: [
        { name: 'ICICI Securities', stance: 'Buy', target: '920', date: '2026-10-18' },
        { name: 'Geojit Financial Services', stance: 'Buy', target: '2192', date: '2025-05-06' },
        { name: 'Sharekhan', stance: 'Buy', target: '2100' },
      ],
    }, '2026-12-24')).toEqual([
      { name: 'ICICI Securities', stance: 'Buy', target: '920', date: '2026-10-18' },
    ]);
  });

  it('falls back to house calls when a notes array contains no usable note', () => {
    expect(analystNotes({
      notes: [{ name: ' ', heading: '' }, null],
      calls: [{ name: 'Nomura', stance: 'Hold', target: '870', date: '2026-10-25' }],
    })).toEqual([
      { name: 'Nomura', stance: 'Hold', target: '870', date: '2026-10-25' },
    ]);
  });
});

describe('recentStories', () => {
  it('keeps headlines from the last thirty days and drops older news', () => {
    expect(recentStories([
      { title: 'HDFC Bank raises deposit rates', publishedAt: '2026-12-15T10:00:00Z', source: 'Mint' },
      { title: 'HDFC Bank merger update', publishedAt: '2025-12-02T10:00:00Z', source: 'Mint' },
      { title: 'HDFC Bank undated headline', source: 'Mint' },
    ], '2026-12-24')).toEqual([
      { title: 'HDFC Bank raises deposit rates', publishedAt: '2026-12-15T10:00:00Z', source: 'Mint' },
    ]);
  });
});

describe('briefDetailRows stale cache', () => {
  it('keeps the current consensus figures after pre-split notes are dropped', () => {
    expect(briefDetailRows({
      target: '973',
      high: '1270',
      low: '830',
      median: '955',
      consensus: 'Buy',
      analysts: '40',
      sector: 'Banks',
      notes: [
        { name: 'ICICI Securities', stance: 'Buy', target: '920', date: '2026-10-18' },
        { name: 'Geojit Financial Services', stance: 'Buy', target: '2192', date: '2025-05-06' },
      ],
    }, '2026-12-24')).toEqual([
      { label: 'Target', value: '973' },
      { label: 'High target', value: '1270' },
      { label: 'Low target', value: '830' },
      { label: 'Median target', value: '955' },
      { label: 'Consensus', value: 'Buy' },
      { label: 'Analysts', value: '40' },
      { label: 'Sector', value: 'Banks' },
    ]);
  });
});

describe('ratingMix', () => {
  it('folds published ratings into buy, hold, and sell counts', () => {
    expect(ratingMix([
      { name: 'Buy', value: '83' },
      { name: 'Outperform', value: '13' },
      { name: 'Hold', value: '5' },
      { name: 'Underperform', value: '0' },
      { name: 'Sell', value: '2' },
    ])).toEqual({ buy: 96, hold: 5, sell: 2, total: 103 });
  });
});
