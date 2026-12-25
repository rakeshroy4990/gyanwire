import { chromium } from '@playwright/test';
import { mockSignedIn } from '../fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const HOLDINGS = [
  { tradingsymbol: 'OLECTRA', quantity: 12, t1_quantity: 0, average_price: 123456.78, last_price: 134567.89, close_price: 130000, pnl: 123456 },
  { tradingsymbol: 'VERYLONGTRADINGSYMBOLNAME', quantity: 8, t1_quantity: 0, average_price: 1500.5, last_price: 1600.25, close_price: 1590, pnl: 800 },
];
const FUNDS = [
  { fund: 'Parag Parikh Flexi Cap Fund Direct Plan Growth Extra Long Label', tradingsymbol: 'PPFAS', quantity: 120.456, average_price: 72.5, last_price: 81.2, pnl: 1048 },
];

async function mockKite(page) {
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/stocks/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/integrations/kite/status', (route) =>
    route.fulfill(ok({ connected: true, server: 'https://mcp.kite.trade/mcp' })),
  );
  await page.route('**/api/integrations/kite/data', (route) =>
    route.fulfill(ok({
      saved: true,
      savedAt: new Date().toISOString(),
      results: [
        { name: 'get_holdings', ok: true, data: HOLDINGS },
        { name: 'get_mf_holdings', ok: true, data: FUNDS },
      ],
    })),
  );
  await page.route('**/api/integrations/kite/history**', (route) =>
    route.fulfill(ok({
      events: [{
        symbol: 'VERYLONGTRADINGSYMBOLNAME',
        side: 'buy',
        sideLabel: 'Bought',
        quantity: 12,
        price: 123456.78,
        pnl: null,
        recordedAt: new Date().toISOString(),
      }],
    })),
  );
}

const browser = await chromium.launch({ headless: true });

async function shot(name, viewport, path, extra) {
  const context = await browser.newContext({
    viewport,
    isMobile: viewport.width < 1000,
    hasTouch: viewport.width < 1000,
  });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('gyanwire.hideRupees', extra?.hide ? '1' : '0'));
  await mockSignedIn(page);
  await mockKite(page);
  await page.goto(`http://localhost:5180${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  if (extra?.scroll) await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView(), extra.scroll);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `/tmp/adv-${name}.png`, fullPage: Boolean(extra?.full) });
  const metrics = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const pick = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { sel, left: r.left, right: r.right, width: r.width, vw, text: (el.innerText || '').slice(0, 80) };
    };
    return {
      vw,
      page: pick('.account-page'),
      conc: pick('.conc-table tbody tr'),
      hist: pick('.mcp-table tbody tr'),
      hold: pick('.mcp-holding-card, .mcp-holdings__scroll'),
      kn: pick('.kn'),
    };
  });
  console.log(name, JSON.stringify(metrics));
  await context.close();
}

await shot('320-conc', { width: 320, height: 720 }, '/share-market/kite?panel=concentration', { scroll: '.conc-table', full: false });
await shot('320-history', { width: 320, height: 720 }, '/share-market/kite/history');
await shot('320-overview', { width: 320, height: 720 }, '/share-market/kite');
await shot('360-conc', { width: 360, height: 800 }, '/share-market/kite?panel=concentration', { scroll: 'h3' });
await shot('844-holdings', { width: 844, height: 390 }, '/share-market/kite/holdings');
await shot('844-history', { width: 844, height: 390 }, '/share-market/kite/history');
await shot('1280-holdings', { width: 1280, height: 800 }, '/share-market/kite/holdings');
await browser.close();
