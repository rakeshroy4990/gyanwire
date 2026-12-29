import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockSignedIn } from './fixtures/mockApi.js';

function ok(data) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'OK', data }) };
}

async function mockDeepAnalysisApis(page) {
  await page.route('**/api/analytics/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/analytics/symbols', (route) => route.fulfill(ok(['RELIANCE'])));
  await page.route('**/api/tickertape/**', (route) => route.fulfill(ok({})));
  await page.route('**/api/kite/**', (route) => route.fulfill(ok({})));
}

test('Kite Deep Analysis starts with the how-to collapsed and expands it from the heading', async ({ page }) => {
  await mockSignedIn(page);
  await mockDeepAnalysisApis(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/share-market/kite/deep-analysis?layout=classic');

  const guide = page.getByRole('region', { name: 'How to use Deep Analysis' });
  await expect(guide.getByRole('heading', { name: 'How to use Deep Analysis in 3 simple steps' })).toBeVisible();
  await expect(guide.getByText('Pick a stock you own — or search any company')).toHaveCount(0);
  await expect(guide.getByRole('button', { name: 'Show guide' })).toBeVisible();

  await guide.getByRole('heading', { name: 'How to use Deep Analysis in 3 simple steps' }).click();
  await expect(guide.getByText('Pick a stock you own — or search any company')).toBeVisible();
  await expect(guide.getByRole('button', { name: 'Hide guide' })).toBeVisible();

  await guide.getByRole('button', { name: 'Hide guide' }).click();
  await expect(guide.getByText('Pick a stock you own — or search any company')).toHaveCount(0);
  await expect(guide.getByRole('button', { name: 'Show guide' })).toBeVisible();
});
