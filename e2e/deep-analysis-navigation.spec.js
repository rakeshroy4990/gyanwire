import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockDeepAnalysisBaseline, analysisFixture } from './fixtures/deepAnalysisBaseline.js';

for (const width of [320, 390, 1440]) {
  test(`long evidence can be closed and navigation stays reachable at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 844});
    await mockDeepAnalysisBaseline(page, {signedIn:true});
    await page.route('**/api/analytics/stocks/HDFCBANK/10y**', r=>r.fulfill({json:{success:true,data:analysisFixture('complete')}}));
    await page.goto('/share-market/kite/deep-analysis');
    const row=page.locator('[aria-controls="analysis-standing"]');
    await expect(row).toBeVisible();
    await row.click();
    const evidence=page.locator('#analysis-standing');
    await expect(evidence).toBeVisible();
    await expect(row).toHaveAttribute('aria-expanded','true');
    // Verify the section header remains reachable while evidence is expanded.
    await evidence.evaluate(el=>{
      const header=document.querySelector('.site-header')?.getBoundingClientRect().height || 0;
      const nav=document.querySelector('.workspace-nav')?.getBoundingClientRect().height || 0;
      window.scrollTo(0,window.scrollY+el.getBoundingClientRect().top-header-nav+Math.min(120,el.offsetHeight/4));
    });
    const navigation=page.getByRole('tablist',{name:'Deep Analysis sections'});
    await expect(navigation).toBeInViewport();
    await row.click();
    await expect(evidence).toBeHidden();
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    await row.click();
    await expect(evidence).toBeVisible();
    await page.locator('.decision').click({position:{x:8,y:8}});
    await expect(evidence).toBeHidden();
    await row.click();
    await navigation.getByRole('tab',{name:'Stock plan',exact:true}).click();
    await expect(evidence).toBeHidden();
    await expect(page.getByRole('region',{name:'Stock verdict and next step summary'})).toBeInViewport();
    await navigation.getByRole('tab',{name:'Growth',exact:true}).click();
    await expect(page.getByRole('region',{name:'Financial growth analysis'})).toBeVisible();
    await page.getByText('All periods and metrics',{exact:true}).click();
    const details=page.locator('.growth-evidence').first();
    await details.getByRole('button',{name:'Collapse details'}).click();
    await expect(details).not.toHaveAttribute('open','');
    await navigation.getByRole('tab',{name:'Stock plan',exact:true}).click();
    await expect(row).toBeVisible();
    await page.getByRole('button',{name:'Change stock',exact:true}).click();
    await expect(page.getByRole('combobox',{name:/Search Indian stocks/})).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
