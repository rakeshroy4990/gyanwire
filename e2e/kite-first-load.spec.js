import { test, expect } from '@playwright/test';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const HOLDINGS = Array.from({ length: 42 }, (_, i) => ({
  tradingsymbol: i === 0 ? 'OLECTRA' : `SYM${i}`,
  quantity: i === 0 ? 0 : 10,
  t1_quantity: i === 0 ? 271 : 0,
  average_price: 100,
  last_price: 110,
  close_price: 109,
  pnl: 100,
}));

async function watchConnectHeading(page) {
  await page.addInitScript(() => {
    window.__sawConnect = false;
    const check = () => {
      if ([...document.querySelectorAll('h2')].some((heading) => heading.textContent.trim() === 'Connect')) {
        window.__sawConnect = true;
      }
    };
    const start = () => {
      check();
      new MutationObserver(check).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    };
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start);
  });
}

async function mockConnectedKite(page, { delayMs = 400 } = {}) {
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/stocks/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/integrations/kite/status', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill(ok({ connected: true, server: 'https://mcp.kite.trade/mcp' }));
  });
  await page.route('**/api/integrations/kite/data', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill(ok({
      saved: true,
      savedAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
      results: [{ name: 'get_holdings', ok: true, data: HOLDINGS }],
    }));
  });
}

test('first click on connected Kite shows holdings and never the Connect card', async ({ page }) => {
  await mockSignedIn(page);
  await watchConnectHeading(page);
  await mockConnectedKite(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/mcp');
  await page.getByRole('link', { name: /Kite/ }).click();

  await expect(page.getByText('symbols')).toBeVisible();
  await expect(page.getByText('42').first()).toBeVisible();
  await expect(page.getByText(/Connected/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Connect' })).toHaveCount(0);
  await expect(page.getByText('Today')).toBeVisible();
  expect(await page.evaluate(() => window.__sawConnect)).toBe(false);

  await page.getByRole('tab', { name: 'Holdings' }).click();
  await expect(page.getByRole('rowheader', { name: 'OLECTRA' })).toBeVisible();
  await expect(page.getByRole('row', { name: /OLECTRA/ })).toContainText('271');
});

test('disconnected Kite still shows Connect after the check finishes', async ({ page }) => {
  await mockSignedIn(page);
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/integrations/kite/status', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill(ok({ connected: false, server: 'https://mcp.kite.trade/mcp' }));
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite');

  await expect(page.getByRole('heading', { name: 'Connect' })).toBeVisible();
  await expect(page.getByText('symbols')).toHaveCount(0);
});
