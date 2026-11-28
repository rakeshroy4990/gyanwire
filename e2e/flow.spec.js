import { test, expect } from '@playwright/test';
import { mockSignedIn, PLAN, STORY } from './fixtures/mockApi.js';

const SHOTS = 'test-results/ux';

function studioUrl() {
  const q = new URLSearchParams({
    url: STORY.url,
    title: STORY.title,
    description: STORY.description,
    industry: STORY.industry,
    signalType: STORY.signalType,
    whyIdea: STORY.whyIdea,
  });
  return `/news/${STORY.id}/ideas?${q}`;
}

test.describe('idea studio', () => {
  test('story, ideas, compare and launch chooser', async ({ page }, info) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(studioUrl());

    await expect(page.getByRole('heading', { level: 1, name: STORY.title })).toBeVisible();
    await expect(page.getByRole('heading', { name: '3 ideas from this story' })).toBeVisible();
    await expect(page.getByText('Best bet', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/studio-1440.png`, fullPage: true });

    await page.getByRole('button', { name: 'First week, test and risks' }).first().click();
    await expect(page.getByText('Write a 60-second script')).toBeVisible();
    await expect(page.locator('.studio-card.is-best')).toContainText('Calibration log service');

    const compare = page.getByRole('button', { name: 'Add to compare' });
    await compare.nth(0).click();
    await compare.nth(0).click();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Compare ideas' })).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/studio-compare-1440.png` });
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Use this idea' }).nth(0).click();
    await expect(page.getByRole('radio', { name: /Launch with content/ })).toBeChecked();
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/studio-launch-1440.png`, fullPage: true });
    await page.getByRole('radio', { name: /Build the business plan/ }).click();
    await expect(page.getByRole('link', { name: 'Open the business planner' })).toHaveAttribute('href', /\/plan\?ideaId=idea-2/);
    await page.getByRole('radio', { name: /Launch with content/ }).click();
    await page.getByRole('button', { name: 'Build plan' }).click();
    await expect(page).toHaveURL(/\/action-plan\/plan-e2e-1/);
    info.annotations.push({ type: 'shots', description: SHOTS });
  });

  test('studio on a phone', async ({ page }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(studioUrl());
    await expect(page.getByRole('heading', { name: '3 ideas from this story' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/studio-390.png`, fullPage: true });
  });
});

test.describe('plan board', () => {
  test('summary, timeline and inline step on desktop', async ({ page }) => {
    let bulk = 0;
    let single = 0;
    page.on('request', (req) => {
      if (/\/steps\?path=/.test(req.url())) bulk += 1;
      else if (/\/steps\/s\d+(\?|$)/.test(req.url()) && req.method() === 'GET') single += 1;
    });
    await mockSignedIn(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/action-plan/${PLAN.planId}`);

    await expect(page.getByRole('heading', { level: 1, name: PLAN.angle.oneLine })).toBeVisible();
    await expect(page.getByText(PLAN.angle.test)).toBeVisible();
    await expect(page.getByRole('img', { name: '1 of 5 steps done' })).toBeVisible();

    const panel = page.locator('.plan-board__right');
    await expect(panel.getByRole('heading', { level: 2, name: 'Write the 60-second script' })).toBeVisible();
    await expect(panel.getByRole('button', { name: /facts\.md, made in step 1/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Copy Hook' }).first()).toBeVisible();
    await expect(panel.getByText('0:00-0:03')).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Open' })).toHaveAttribute('href', 'https://example.com/template');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/board-1440.png`, fullPage: true });

    await page.getByRole('button', { name: /Edit with captions/ }).click();
    await expect(page).toHaveURL(/step=s4/);
    await expect(panel.getByRole('heading', { level: 2, name: 'Edit with captions' })).toBeVisible();

    await page.keyboard.press('k');
    await expect(page).toHaveURL(/step=s3/);
    await page.keyboard.press('j');
    await expect(page).toHaveURL(/step=s4/);

    await panel.getByRole('radio', { name: /Paid/ }).click();
    await expect(page).toHaveURL(/path=paid/);
    await expect(panel.getByRole('link', { name: 'Notion AI' })).toBeVisible();
    await expect(panel.getByText('Paid ₹850/mo')).toBeVisible();

    await panel.getByRole('button', { name: 'Mark done' }).click();
    await expect(page.getByText('Step 4 done')).toBeVisible();
    await expect(page.getByRole('img', { name: '2 of 5 steps done' })).toBeVisible();

    await panel.getByRole('button', { name: 'Need help?' }).click();
    await expect(panel.getByText('Use the template link and keep it short.')).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/board-step-1440.png` });

    expect(bulk).toBeGreaterThanOrEqual(1);
    expect(single).toBe(0);
  });

  test('old step links redirect into the board', async ({ page }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/action-plan/${PLAN.planId}/steps/s3`);
    await expect(page).toHaveURL(new RegExp(`/action-plan/${PLAN.planId}\\?step=s3`));
    await expect(page.locator('.plan-board__right').getByRole('heading', { level: 2, name: 'Record on your phone' })).toBeVisible();
  });

  test('step opens in a drawer on a phone', async ({ page }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/action-plan/${PLAN.planId}`);
    await expect(page.getByRole('heading', { level: 1, name: PLAN.angle.oneLine })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/board-390.png`, fullPage: true });
    await page.getByRole('button', { name: /Record on your phone/ }).click();
    const drawer = page.getByRole('dialog', { name: '3. Record on your phone' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Mark done' })).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/board-step-390.png` });
  });
});
