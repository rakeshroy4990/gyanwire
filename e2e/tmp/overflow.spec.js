import { test } from '@playwright/test';
import { mockSignedIn, PLAN } from '../fixtures/mockApi.js';
for (const url of [`/action-plan/${PLAN.planId}`, '/news']) {
  test(`overflow ${url}`, async ({ page }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url);
    await page.waitForTimeout(800);
    const out = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const rows = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.right > vw + 1 && r.width > 0) rows.push(`${el.tagName}.${String(el.className).slice(0, 60)} right=${Math.round(r.right)} w=${Math.round(r.width)}`);
      }
      return { vw, sw: document.documentElement.scrollWidth, rows: rows.slice(0, 12) };
    });
    console.log(url, JSON.stringify(out, null, 1));
  });
}
