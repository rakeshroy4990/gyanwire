import {test,expect} from './fixtures/deepAnalysisTest.js';
import {mockDeepAnalysisBaseline,analysisFixture} from './fixtures/deepAnalysisBaseline.js';

test.describe('Step 1: shared rating semantics',()=>{
  for(const width of [320,390,1440]) test('theme, data state and row interaction at '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto('/__fixtures__/analysis-status.html');
    const summary=page.locator('.analysis');
    for(const [id,status] of Object.entries({growth:'positive',finance:'positive',value:'mixed',price:'weak',standing:'positive',outlook:'forecast',dividend:'info'})){
      await expect(summary.locator(`[aria-controls="analysis-${id}"] .da-status`)).toHaveAttribute('data-da-status',status);
    }
    await expect(summary.locator('[aria-controls="analysis-growth"] .da-status')).toHaveAttribute('data-provisional','true');
    await expect(summary.locator('[aria-controls="analysis-growth"]')).toContainText('Provisional');
    await page.getByRole('button',{name:'Toggle peer availability'}).click();
    await expect(summary.locator('[aria-controls="analysis-standing"] .da-status')).toHaveAttribute('data-da-status','unknown');
    await expect(summary.locator('[aria-controls="analysis-standing"]')).toContainText('Unranked');
    await page.getByRole('button',{name:'Show lowest-ranked strong peer'}).click();
    await expect(summary.locator('[aria-controls="analysis-standing"] .da-status')).toHaveAttribute('data-da-status','weak');
    await expect(summary.locator('[aria-controls="analysis-standing"]')).toContainText('#4 of 4 same-type companies');
    await summary.locator('[aria-controls="analysis-value"]').click();
    await expect(summary.locator('#analysis-value')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(summary.locator('#analysis-value')).toBeHidden();
    const badge=summary.locator('[aria-controls="analysis-value"] .da-status');
    const light=await badge.evaluate(el=>getComputedStyle(el).color);
    await page.getByRole('button',{name:'Switch theme'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    expect(await badge.evaluate(el=>getComputedStyle(el).color)).not.toBe(light);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
  for(const kind of ['complete','partial','inactive','empty','failedPeers']) test('full route '+kind,async({page})=>{
    const unexpected=await mockDeepAnalysisBaseline(page,{signedIn:true});
    await page.route('**/api/analytics/stocks/HDFCBANK/10y**',r=>r.fulfill({json:{success:true,data:analysisFixture(kind)}}));
    if(kind==='failedPeers') await page.route('**/api/analytics/stocks/peers**',r=>r.fulfill({status:503,json:{success:false}}));
    await page.goto('/share-market/kite/deep-analysis');
    await expect(page.getByRole('region',{name:'Stock verdict and next step summary'})).toBeVisible();
    const badges=page.locator('.analysis .da-status');
    expect(await badges.count()).toBeGreaterThan(0);
    for(const badge of await badges.all()) await expect(badge).toHaveAttribute('data-da-status',/^(positive|mixed|weak|unknown|info|forecast|critical)$/);
    expect(unexpected).toEqual([]);
  });
});

test('full page fixture: select a stock and inspect data gaps',async({page})=>{
  await page.goto('/__fixtures__/comparison-entry.html');
  await page.getByRole('combobox',{name:/Search Indian stocks/}).fill('HDFC');
  await page.getByRole('option',{name:/HDFCBANK/}).click();
  await expect(page.getByRole('region',{name:'Stock verdict and next step summary'})).toContainText('HDFCBANK');
  await expect(page.locator('[aria-controls="analysis-standing"] .da-status')).toHaveAttribute('data-da-status','unknown');
  await page.getByRole('button',{name:/Data gaps/}).click();
  await expect(page.locator('#analysis-gaps .da-status').first()).toHaveAttribute('data-da-status','unknown');
});
