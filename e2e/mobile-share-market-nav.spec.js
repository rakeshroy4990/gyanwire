import { test, expect } from '@playwright/test';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

const HOLDINGS = [
  {
    tradingsymbol: 'OLECTRA',
    quantity: 12,
    t1_quantity: 0,
    average_price: 100,
    last_price: 110,
    close_price: 109,
    pnl: 120,
  },
  {
    tradingsymbol: 'HDFCBANK',
    quantity: 8,
    t1_quantity: 0,
    average_price: 1500,
    last_price: 1600,
    close_price: 1590,
    pnl: 800,
  },
];

async function mockConnectedKite(page) {
  await page.route('**/api/integrations/kite/**', (route) => route.fulfill(ok({ connected: true })));
  await page.route('**/api/integrations/tickertape/**', (route) => route.fulfill(ok({ connected: false })));
  await page.route('**/api/stocks/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/portfolio/directory', (route) => route.fulfill(ok([])));
  await page.route('**/api/integrations/kite/status', (route) =>
    route.fulfill(ok({ connected: true, server: 'https://mcp.kite.trade/mcp' })),
  );
  await page.route('**/api/integrations/kite/data', (route) =>
    route.fulfill(ok({
      saved: true,
      savedAt: new Date().toISOString(),
      results: [{ name: 'get_holdings', ok: true, data: HOLDINGS }],
    })),
  );
}

async function expectFullyOnScreen(locator, label) {
  await expect(locator, label).toBeVisible();
  const box = await locator.boundingBox();
  const viewport = locator.page().viewportSize();
  expect(box, `${label} has a box`).toBeTruthy();
  expect(box.x, `${label} starts on screen`).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, `${label} ends on screen`).toBeLessThanOrEqual(viewport.width + 1);
}

const SECTION_TABS = ['Overview', 'Holdings', 'Deep Analysis', 'Learn', 'News', 'History'];
const SHARE_PANELS = ['Summary', 'Largest holdings', 'Concentration', 'Sectors', 'Sectors you can add'];
const HEADER_LINKS = ['Home', 'News', 'My ideas', 'Pricing', 'MCP Server'];

test.describe('mobile share-market menus', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await mockSignedIn(page);
    await mockConnectedKite(page);
  });

  test('Kite overview keeps every header link, section tab, and overview panel on screen', async ({ page }) => {
    await page.goto('/share-market/kite');
    await expect(page.getByRole('heading', { name: 'Kite' })).toBeVisible();

    const primary = page.getByRole('navigation', { name: 'Primary' });
    for (const name of HEADER_LINKS) {
      const link = primary.getByRole('link', { name });
      await link.scrollIntoViewIfNeeded();
      await expectFullyOnScreen(link, name);
    }

    await expectFullyOnScreen(page.getByRole('tab', { name: 'Shares' }), 'Shares');
    await expectFullyOnScreen(page.getByRole('tab', { name: 'Mutual funds' }), 'Mutual funds');

    for (const name of SECTION_TABS) {
      await expectFullyOnScreen(page.getByRole('tab', { name }), name);
    }

    for (const name of SHARE_PANELS) {
      await expectFullyOnScreen(page.getByRole('button', { name, exact: true }), name);
    }
  });

  test('Kite holdings keeps the selected section tab and holding facts on screen', async ({ page }) => {
    await page.goto('/share-market/kite/holdings');
    await expect(page.getByRole('heading', { name: 'Kite' })).toBeVisible();

    for (const name of SECTION_TABS) {
      await expectFullyOnScreen(page.getByRole('tab', { name }), name);
    }

    const card = page.locator('.mcp-holding-card').filter({ hasText: 'OLECTRA' });
    await expect(card).toBeVisible();
    await expectFullyOnScreen(card.getByText('Total invested'), 'Total invested');
    await expectFullyOnScreen(card.getByText('Dividends / year'), 'Dividends / year');
    await expectFullyOnScreen(card.getByRole('link', { name: 'What analysts has to say?' }), 'holding step');
  });

  test('Kite summary and concentration keep health facts and gap columns on screen', async ({ page }) => {
    await page.goto('/share-market/kite');
    await expect(page.getByRole('heading', { name: 'Kite' })).toBeVisible();
    await expectFullyOnScreen(page.getByText('Today', { exact: true }), 'Today');
    await expectFullyOnScreen(page.getByText('Total invested'), 'Total invested');
    await expectFullyOnScreen(page.locator('.health-summary'), 'health summary');

    await page.goto('/share-market/kite?panel=concentration');
    await expect(page.getByRole('heading', { name: 'Where the weight sits' })).toBeVisible();
    await expectFullyOnScreen(page.locator('.conc-bench').first(), 'benchmark weight');
    await expectFullyOnScreen(page.locator('.conc-div').first(), 'weight bar');
    await expect(page.getByText('What you are missing')).toBeVisible();
    await expectFullyOnScreen(page.locator('.conc-table [data-label="Gap"]').first(), 'gap');
    await expectFullyOnScreen(page.locator('.conc-table [data-label="Status"]').first(), 'status');
    await expectFullyOnScreen(page.locator('.conc-table [data-label="Largest names"]').first(), 'largest names');
  });
});

test.describe('mobile share-market menus at 360', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await mockSignedIn(page);
    await mockConnectedKite(page);
  });

  test('Kite overview keeps header links, section tabs, and summary facts on a 360px phone', async ({ page }) => {
    await page.goto('/share-market/kite');
    await expect(page.getByRole('heading', { name: 'Kite' })).toBeVisible();

    const primary = page.getByRole('navigation', { name: 'Primary' });
    for (const name of HEADER_LINKS) {
      const link = primary.getByRole('link', { name });
      await link.scrollIntoViewIfNeeded();
      await expectFullyOnScreen(link, name);
    }
    for (const name of SECTION_TABS) {
      await expectFullyOnScreen(page.getByRole('tab', { name }), name);
    }
    await expectFullyOnScreen(page.locator('.health-summary'), 'health summary');
    await expectFullyOnScreen(page.getByText('Today', { exact: true }), 'Today');
    await expectFullyOnScreen(page.getByRole('button', { name: 'How is this calculated?' }), 'score calculation');
    const nextSteps = page.getByRole('button', { name: 'See review steps', exact: true });
    await expectFullyOnScreen(nextSteps, 'next steps');
    await nextSteps.click();
    const review = page.getByRole('region', { name: /^Your next (?:\d+ steps|step)$/ });
    await expect(review).toBeVisible();
    await expect(review.getByRole('button', { name: /See the position-size scenario/ })).toBeVisible();
    await expect(review.getByText('Map your remaining holdings', { exact: true })).toBeVisible();
    await expect(page.getByText('Low confidence', { exact: true })).toBeVisible();
  });
});

test.describe('mobile share-market facts at 320', () => {
  test.use({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await mockSignedIn(page);
    await mockConnectedKite(page);
  });

  test('concentration gap facts and history rupees stay on a 320px phone', async ({ page }) => {
    await page.route('**/api/integrations/kite/history**', (route) =>
      route.fulfill(ok({
        events: [{
          symbol: 'VERYLONGTRADINGSYMBOLNAME',
          side: 'buy',
          sideLabel: 'Bought',
          quantity: 12,
          price: 123456.78,
          pnl: 1200,
          recordedAt: '2026-12-25T14:00:00Z',
        }],
      })),
    );
    await page.goto('/share-market/kite?panel=concentration');
    await expect(page.getByRole('heading', { name: 'Where the weight sits' })).toBeVisible();
    await expectFullyOnScreen(page.locator('.conc-table [data-label="Sector"]').first(), 'sector');
    await expectFullyOnScreen(page.locator('.conc-table [data-label="Gap"]').first(), 'gap');
    await expectFullyOnScreen(page.locator('.conc-table [data-label="Status"]').first(), 'status');

    await page.goto('/share-market/kite/history');
    await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
    await expectFullyOnScreen(page.locator('.mcp-table [data-label="Share"]').first(), 'history share');
    await expectFullyOnScreen(page.locator('.mcp-table [data-label="Price"]').first(), 'history price');
    await expectFullyOnScreen(page.locator('.mcp-table [data-label="Profit/loss"]').first(), 'history pnl');
  });
});

test.describe('landscape phone holdings', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await mockSignedIn(page);
    await mockConnectedKite(page);
  });

  test('landscape holdings keep rupee facts and the analyst step on screen', async ({ page }) => {
    await page.goto('/share-market/kite/holdings');
    await expect(page.getByRole('heading', { name: 'Kite' })).toBeVisible();
    const card = page.locator('.mcp-holding-card').filter({ hasText: 'OLECTRA' });
    await expect(card).toBeVisible();
    await expectFullyOnScreen(card.getByText('Total invested'), 'Total invested');
    await expectFullyOnScreen(card.getByText('Dividends / year'), 'Dividends / year');
    await expectFullyOnScreen(card.getByRole('link', { name: 'What analysts has to say?' }), 'holding step');
  });
});

test.describe('tablet share-market menus at 768', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test.beforeEach(async ({ page }) => {
    await mockSignedIn(page);
    await mockConnectedKite(page);
  });

  test('iPad portrait keeps History and holding facts on screen', async ({ page }) => {
    await page.goto('/share-market/kite');
    await expect(page.getByRole('heading', { name: 'Kite' })).toBeVisible();
    for (const name of SECTION_TABS) {
      await expectFullyOnScreen(page.getByRole('tab', { name }), name);
    }

    await page.goto('/share-market/kite/holdings');
    const card = page.locator('.mcp-holding-card').filter({ hasText: 'OLECTRA' });
    await expect(card).toBeVisible();
    await expectFullyOnScreen(card.getByText('Total invested'), 'Total invested');
    await expectFullyOnScreen(card.getByText('Dividends / year'), 'Dividends / year');
    await expectFullyOnScreen(card.getByRole('link', { name: 'What analysts has to say?' }), 'holding step');
  });
});

test.describe('desktop kite holdings stay tabular', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ page }) => {
    await mockSignedIn(page);
    await mockConnectedKite(page);
  });

  test('1280px keeps the horizontal Kite nav and holdings table', async ({ page }) => {
    await page.goto('/share-market/kite/holdings');
    await expect(page.getByRole('heading', { name: 'Kite' })).toBeVisible();
    await expect(page.locator('.mcp-holding-card')).toHaveCount(0);
    await expect(page.getByRole('rowheader', { name: 'OLECTRA' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Kite navigation' });
    const overview = nav.getByRole('tab', { name: 'Overview' });
    const history = nav.getByRole('tab', { name: 'History' });
    const overviewBox = await overview.boundingBox();
    const historyBox = await history.boundingBox();
    expect(overviewBox.y).toBeCloseTo(historyBox.y, 0);
  });
});
