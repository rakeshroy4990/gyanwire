import { expect, test } from '@playwright/test';
import { baselineAsOf, mockDeepAnalysisBaseline } from './fixtures/deepAnalysisBaseline.js';

const url = '/share-market/kite/deep-analysis';
test.use({ serviceWorkers: 'block' });

test('01-A signed-out entry is isolated', async ({ page }) => {
  const unexpected = await mockDeepAnalysisBaseline(page);
  await page.goto(url);
  await expect(page.getByText('Sign in to see your step-by-step stock plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Build Stock Plan' })).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('01-A signed-in entry uses only fixture holdings', async ({ page }) => {
  const unexpected = await mockDeepAnalysisBaseline(page, { signedIn: true });
  await page.goto(url);
  const holdings = page.getByRole('list', { name: 'Top 5 portfolio holdings by invested amount' });
  await expect(holdings.getByRole('button', { name: 'HDFCBANK', exact: true })).toBeVisible();
  expect(unexpected).toEqual([]);
});

test('01-A the isolation guard aborts an unregistered API call', async ({ page }) => {
  const unexpected = await mockDeepAnalysisBaseline(page);
  await page.goto(url);
  await expect(page.getByText('Sign in to see your step-by-step stock plan')).toBeVisible();
  const result = await page.evaluate(async () => {
    try {
      await fetch('/api/deep-analysis-fixture-probe');
      return 'completed';
    } catch {
      return 'aborted';
    }
  });
  expect(result).toBe('aborted');
  expect(unexpected).toEqual(['GET /api/deep-analysis-fixture-probe']);
});

test('01-B the fixture supplies the same identity, values and clock across fresh pages', async ({ browser, baseURL }) => {
  const snapshots = [];
  for (let run = 0; run < 2; run += 1) {
    const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
    try {
      const page = await context.newPage();
      const unexpected = await mockDeepAnalysisBaseline(page, { signedIn: true });
      const data = page.waitForResponse('**/api/integrations/kite/data');
      await page.goto(url);
      await expect(page.getByRole('button', { name: /HDFCBANK/ })).toBeVisible();
      const response = await (await data).json();
      snapshots.push({
        holding: response.data.results[0].data[0],
        date: await page.evaluate(() => new Date().toISOString()),
      });
      expect(unexpected).toEqual([]);
    } finally {
      await context.close();
    }
  }
  expect(snapshots).toEqual(Array(2).fill({
    holding: {
      tradingsymbol: 'HDFCBANK', isin: 'SYNTHETIC-001', quantity: 100,
      average_price: 711.67, last_price: 861.2, pnl: 14953,
    },
    date: new Date(baselineAsOf).toISOString(),
  }));
});
