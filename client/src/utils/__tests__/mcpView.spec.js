import { describe, expect, it } from 'vitest';
import {
  accountSummary,
  holdingAmount,
  holdingsByAmount,
  holdingsHeadline,
  holdingsPage,
  holdingsTotal,
  learnSteps,
  presentResult,
  readAnalyst,
  readTickertape,
  storiesForHoldings,
  tickertapeNotice,
} from '../mcpView.js';

describe('presentResult', () => {
  it('turns a portfolio object into labeled lines and keeps the server text', () => {
    const view = presentResult({
      name: 'get_portfolio',
      ok: true,
      text: 'INFY 10 shares',
      data: { symbol: 'INFY', quantity: 10 },
    });
    expect(view.title).toBe('get_portfolio');
    expect(view.ok).toBe(true);
    expect(view.text).toBe('INFY 10 shares');
    expect(view.lines).toEqual([
      { label: 'Symbol', value: 'INFY' },
      { label: 'Quantity', value: '10' },
    ]);
  });

  it('summarizes a list of holdings', () => {
    const view = presentResult({
      name: 'holdings',
      ok: true,
      data: [{ symbol: 'TCS', value: 1200 }, { name: 'Gold' }],
    });
    expect(view.lines).toEqual([
      { label: 'TCS', value: '1200' },
      { label: 'Gold', value: '' },
    ]);
  });
});

describe('readTickertape', () => {
  it('pulls holdings and stories out of a JSON blob', () => {
    const blob = JSON.stringify({
      portfolio: {
        holdings: [
          { tradingsymbol: 'INFY', companyName: 'Infosys', quantity: 10, currentValue: 15000, changePercent: 1.4 },
          { tradingsymbol: 'TCS', companyName: 'Tata Consultancy Services', netQty: 2, ltp: 4100 },
        ],
      },
      articles: [
        { title: 'Infosys raises its full-year guidance', url: 'https://example.com/infy', source: 'Mint' },
      ],
    });
    const shaped = readTickertape([{ name: 'get_portfolio', ok: true, text: blob }]);
    expect(shaped.holdings.map((row) => row.symbol)).toEqual(['INFY', 'TCS']);
    expect(shaped.holdings[0]).toMatchObject({ name: 'Infosys', quantity: 10, value: 15000, change: 1.4 });
    expect(shaped.holdings[1]).toMatchObject({ name: 'Tata Consultancy Services', quantity: 2, price: 4100 });
    expect(holdingsHeadline(shaped.holdings)).toBe('2 symbols');
    expect(shaped.news).toEqual([
      {
        title: 'Infosys raises its full-year guidance',
        url: 'https://example.com/infy',
        source: 'Mint',
        summary: '',
      },
    ]);
  });
});

describe('holdings headline and pages', () => {
  it('does not add market figures into an account total', () => {
    const blob = JSON.stringify({
      portfolio: {
        holdings: [
          { tradingsymbol: 'INFY', companyName: 'Infosys', quantity: 10, currentValue: 15000 },
        ],
      },
      quotes: [
        { symbol: 'INFY', ltp: 1500, value: 56080016766.6 },
        { ticker: 'TCS', price: 4100, value: 100000 },
      ],
    });
    const shaped = readTickertape([{ name: 'get_portfolio', ok: true, text: blob }]);
    expect(shaped.holdings.find((row) => row.symbol === 'INFY').value).toBe(15000);
    expect(shaped.holdings.find((row) => row.symbol === 'TCS').value).toBe('');
    expect(holdingsHeadline(shaped.holdings)).toBe('2 symbols');
  });

  it('shows twenty holdings per page and clamps the page number', () => {
    const rows = Array.from({ length: 81 }, (_, index) => ({ symbol: `S${index}` }));
    const first = holdingsPage(rows, 1);
    expect(first.rows).toHaveLength(20);
    expect(first.pages).toBe(5);
    expect(first.from).toBe(1);
    expect(first.to).toBe(20);
    const last = holdingsPage(rows, 9);
    expect(last.page).toBe(5);
    expect(last.rows).toHaveLength(1);
    expect(last.from).toBe(81);
    expect(last.to).toBe(81);
  });
});

describe('holdings by amount', () => {
  it('sorts largest amount first and sums the same figures', () => {
    const rows = [
      { symbol: 'TCS', quantity: 2, price: 4100 },
      { symbol: 'INFY', quantity: 10, value: 15000 },
      { symbol: 'SBIN' },
    ];
    expect(holdingAmount(rows[0])).toBe(8200);
    expect(holdingsByAmount(rows).map((row) => row.symbol)).toEqual(['INFY', 'TCS', 'SBIN']);
    expect(holdingsTotal(rows)).toBe(23200);
  });
});

describe('readAnalyst', () => {
  it('keeps the analyst target for the requested symbol', () => {
    const blob = JSON.stringify({
      quotes: [
        { symbol: 'TCS', targetPrice: 4500, pe: 28 },
        {
          symbol: 'INFY',
          targetPrice: 1900,
          targetHigh: 2100,
          targetLow: 1600,
          recommendation: 'Buy',
          analystCount: 32,
          upsidePercent: 12.4,
          peRatio: 24,
          sector: 'Technology',
        },
      ],
    });
    const brief = readAnalyst([{ name: 'research', text: blob }], 'infy');
    expect(brief.target).toBe(1900);
    expect(brief.high).toBe(2100);
    expect(brief.low).toBe(1600);
    expect(brief.recommendation).toBe('Buy');
    expect(brief.analysts).toBe(32);
    expect(brief.upside).toBe(12.4);
    expect(brief.facts).toEqual([
      { label: 'Sector', value: 'Technology' },
      { label: 'P/E', value: 24 },
    ]);
  });
});

describe('tickertapeNotice', () => {
  it('replaces a CloudFront block page with a short sentence', () => {
    const page = '403 ERROR The request could not be satisfied. Request blocked. Generated by cloudfront (CloudFront) Request ID: abc';
    expect(tickertapeNotice(page)).toBe('Tickertape blocked this refresh. The last saved copy is unchanged.');
    expect(tickertapeNotice('Connect Tickertape again.')).toBe('Connect Tickertape again.');
  });
});

describe('accountSummary', () => {
  it('summarizes symbols without listing every row', () => {
    const summary = accountSummary(
      [
        { symbol: 'INFY', name: 'Infosys', quantity: 10, price: 1500 },
        { symbol: 'TCS', name: 'Tata Consultancy Services', price: 4100 },
        { symbol: 'HDFC', price: 1600 },
        { symbol: 'SBIN' },
      ],
      [{ title: 'Infosys raises guidance' }],
    );
    expect(summary.symbols).toBe(4);
    expect(summary.held).toBe(1);
    expect(summary.priced).toBe(3);
    expect(summary.stories).toBe(1);
    expect(summary.sentence).toBe(
      'Tickertape sent 4 symbols, including Infosys, Tata Consultancy Services, and HDFC. 1 includes a quantity. 1 story came back with the account.',
    );
  });
});

describe('learnSteps', () => {
  it('gives every holding its own news step', () => {
    const steps = learnSteps([
      { symbol: 'INFY', name: 'Infosys' },
      { symbol: 'TCS', name: 'Tata Consultancy Services' },
      { symbol: 'HDFC' },
      { symbol: 'SBIN' },
      { symbol: 'RELIANCE', name: 'Reliance' },
    ]);
    expect(steps).toHaveLength(5);
    expect(steps[0]).toMatchObject({
      symbol: 'INFY',
      title: 'Read what was published about Infosys',
      to: { name: 'tickertape-news', query: { symbol: 'INFY' } },
    });
    expect(steps[2].title).toBe('Read what was published about HDFC');
    expect(steps.every((step) => step.to.name === 'tickertape-news')).toBe(true);
  });

  it('points at holdings when no symbol came back', () => {
    expect(learnSteps([])).toEqual([{
      symbol: '',
      title: 'Open your holdings',
      detail: 'Tickertape has not sent a share we can name yet. Check the connection, then come back.',
      to: { name: 'tickertape-holdings' },
    }]);
  });
});

describe('storiesForHoldings', () => {
  it('keeps stories that mention a holding and can narrow to one symbol', () => {
    const holdings = [
      { symbol: 'INFY', name: 'Infosys' },
      { symbol: 'TCS', name: 'Tata Consultancy Services' },
    ];
    const items = [
      { title: 'Infosys wins a large deal', url: 'https://example.com/a' },
      { title: 'Oil prices steady', url: 'https://example.com/b' },
      { title: 'TCS opens a new campus', url: 'https://example.com/c' },
      { title: 'Quarterly update', description: 'Infosys raised its margin outlook', url: 'https://example.com/d' },
    ];
    expect(storiesForHoldings(items, holdings).map((item) => item.title)).toEqual([
      'Infosys wins a large deal',
      'TCS opens a new campus',
      'Quarterly update',
    ]);
    expect(storiesForHoldings(items, holdings, 'TCS').map((item) => item.title)).toEqual([
      'TCS opens a new campus',
    ]);
  });
});
