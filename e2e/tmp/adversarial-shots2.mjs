import { chromium } from '@playwright/test';
import { mockSignedIn } from '../fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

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
        { name: 'get_holdings', ok: true, data: [
          { tradingsymbol: 'OLECTRA', quantity: 12, average_price: 123456.78, last_price: 134567.89, close_price: 130000, pnl: 123456 },
          { tradingsymbol: 'VERYLONGTRADINGSYMBOLNAME', quantity: 8, average_price: 1500.5, last_price: 1600.25, close_price: 1590, pnl: 800 },
        ] },
        { name: 'get_mf_holdings', ok: true, data: [
          { fund: 'Parag Parikh Flexi Cap Fund Direct Plan Growth Extra Long Label', tradingsymbol: 'PPFAS', quantity: 120.456, average_price: 72.5, last_price: 81.2, pnl: 1048 },
        ] },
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
        pnl: 1200,
        recordedAt: new Date().toISOString(),
      }],
    })),
  );
}

const browser = await chromium.launch({ headless: true });

async function shot(name, viewport, path, selector) {
  const context = await browser.newContext({ viewport, isMobile: viewport.width < 1000, hasTouch: viewport.width < 1000 });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('gyanwire.hideRupees', '0'));
  await mockSignedIn(page);
  await mockKite(page);
  await page.goto(`http://localhost:5180${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  if (selector) {
    await page.locator(selector).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
  }
  await page.screenshot({ path: `/tmp/adv2-${name}.png` });
  await context.close();
}

await shot('320-history-table', { width: 320, height: 720 }, '/share-market/kite/history', '.mcp-table');
await shot('320-holdings', { width: 320, height: 720 }, '/share-market/kite/holdings', '.mcp-holding-card');
await shot('320-funds', { width: 320, height: 720 }, '/share-market/kite/holdings?book=funds', '.mcp-holding-card');
await shot('390-conc', { width: 390, height: 844 }, '/share-market/kite?panel=concentration', 'h3');
await shot('844-holdings-table', { width: 844, height: 390 }, '/share-market/kite/holdings', '.mcp-table');
await shot('844-history-table', { width: 844, height: 390 }, '/share-market/kite/history', '.mcp-table');
await shot('844-conc', { width: 844, height: 390 }, '/share-market/kite?panel=concentration', '.conc-table');
await shot('932-holdings-table', { width: 932, height: 430 }, '/share-market/kite/holdings', '.mcp-table');
await shot('320-deep', { width: 320, height: 720 }, '/share-market/kite/deep-analysis', '.deep-tabs');
await browser.close();
