import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { expect, it } from 'vitest';
import ExchangeHistory from '../ExchangeHistory.vue';

const view = async stock => renderToString(createSSRApp({ render: () => h(ExchangeHistory, { stock, years:20 }) }));
const sample = {
  found: true, exchange:'BSE', symbol:'EXAMPLE', companyName:'Example Ltd',
  status:'UNKNOWN',
  ohlcv:[{date:'2026-12-23',rawClose:864,open:863,high:866,low:860,volume:12345}],
  coverage:{basis:'RAW_UNVERIFIED_ACTIONS',observations:1,missingArchives:2608,unconfirmedSessions:2608,
    sessionsWithoutTrade:0,missingSample:['2016-12-28']},
};
it('renders nothing when no stock is selected; does not expose operations status', async () => {
  const html = await view(null);
  expect(html).not.toContain('Market data synchronization');
  expect(html).not.toContain('<svg');
});

const webQuote = (session = '2026-12-28', exchange = 'BSE') => ({
  status: 'ok', currency: 'INR', exchange, source: 'Yahoo Finance', price: 870.25,
  session, tradedAt: `${session}T10:00:00Z`, retrievedAt: `${session}T12:00:00Z`,
});
it('shows the December 28 web price, not the December 23 archive price or OHLCV', async () => {
  const html = await view({...sample, currentQuote:webQuote(),
    marketSession:{latestCompletedSession:'2026-12-28'}});
  for (const text of ['BSE · EXAMPLE', '₹870.25', '28 Dec 2026', 'Latest price', 'Yahoo Finance']) expect(html).toContain(text);
  for (const text of ['₹864.00', '23 Dec 2026', '₹863.00', '₹866.00', '₹860.00', '12,345', 'Closing price',
      'UNKNOWN', 'unresolved', '2608', 'First gaps', '2016-12-28', 'Corporate action coverage', 'PostgreSQL', '<svg']) expect(html).not.toContain(text);
});
it('never substitutes the historical close when the quote is unavailable, stale, or from a different exchange', async () => {
  for (const currentQuote of [undefined, {status:'missing'}, {status:'stale'}, webQuote('2026-12-23'), webQuote('2026-12-28','NSE')]) {
    const html = await view({...sample, currentQuote, marketSession:{latestCompletedSession:'2026-12-28'}});
    expect(html).toContain('Current web price');
    expect(html).toContain('Unavailable');
    expect(html).not.toContain('₹864.00');
    expect(html).not.toContain('₹870.25');
    expect(html).not.toContain('Day high');
  }
});
it('only shows exchange OHLCV when its session matches the web quote', async () => {
  const html = await view({...sample, currentQuote:webQuote('2026-12-23'), marketSession:{latestCompletedSession:'2026-12-23'}});
  for (const text of ['₹870.25', 'Exchange session', '23 Dec 2026', '₹863.00', '₹866.00', '₹860.00', '12,345']) expect(html).toContain(text);
  expect(html).not.toContain('₹864.00');
});
it('does not connect unverified or gapped prices into a misleading continuous line', async () => {
  const html = await view({...sample, ohlcv:[{date:'2025-04-01',rawClose:99},{date:'2025-04-03',rawClose:101}]});
  expect(html).toContain('<circle');
  expect(html).not.toContain('<polyline');
  expect(html).not.toContain('₹0.00');
});
it('plots verified continuous prices and exposes date endpoints', async () => {
  const html = await view({...sample, coverage:{basis:'TOTAL_RETURN',missingArchives:0}, ohlcv:[{date:'2025-04-01',rawClose:99},{date:'2025-04-03',rawClose:101}]});
  expect(html).toContain('points="0,115 800,5"');
});
it('only shows fundamentals with a dated published source', async () => {
  const html = await view({...sample, marketSession:{asOf:'2026-12-28T00:00:00Z'}, fundamentals:{
    roe_pct:15, debt_to_equity:0, revenue_yoy_pct:12,
    metricEvidence:{roe_pct:{period:'2026-09-30',publishedAt:'2026-10-20',source:'Company filing'},
      debt_to_equity:{period:'2026-09-30',publishedAt:'2027-01-01',source:'Future filing'}},
  }});
  expect(html).toContain('15%');
  expect(html).toContain('Company filing');
  expect(html).not.toContain('Future filing');
  expect(html).not.toContain('Revenue growth');
});
