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
    await expect(summary.locator('[aria-controls="analysis-standing"]')).toContainText('Peer evidence only');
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

test('full page fixture: retain available peer context without a data gaps counter',async({page})=>{
  await page.goto('/__fixtures__/comparison-entry.html');
  await page.getByRole('combobox',{name:/Search Indian stocks/}).fill('HDFC');
  await page.getByRole('option',{name:/HDFCBANK/}).click();
  await expect(page.getByRole('region',{name:'Stock verdict and next step summary'})).toContainText('HDFCBANK');
  await expect(page.locator('[aria-controls="analysis-standing"] .da-status')).toHaveAttribute('data-da-status','unknown');
  await expect(page.getByText(/Data gaps/i)).toHaveCount(0);
  await expect(page.locator('#analysis-gaps')).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Analysis priorities'}).locator('.attention-count')).toHaveCount(3);
});

test('failed peer request has a real retry instead of a data gap',async({page})=>{
  await mockDeepAnalysisBaseline(page,{signedIn:true});
  await page.route('**/api/analytics/stocks/HDFCBANK/10y**',r=>r.fulfill({json:{success:true,data:analysisFixture()}}));
  let requests=0;
  await page.route('**/api/analytics/stocks/peers?**',r=>{
    requests++;
    return requests===1?r.fulfill({status:503,json:{success:false}}):r.fulfill({json:{success:true,data:[]}});
  });
  await page.goto('/share-market/kite/deep-analysis');
  const standing=page.locator('[aria-controls="analysis-standing"]');
  await expect(standing).toContainText('Retry peers');
  await expect(page.getByText(/Data gaps/i)).toHaveCount(0);
  await standing.click();
  await expect.poll(()=>requests).toBeGreaterThanOrEqual(2);
  await expect(standing).not.toContainText('Retry peers');
});

test('LIC sparse-data regression: use a real metric without implying an overall rating',async({page})=>{
  const unexpected=await mockDeepAnalysisBaseline(page,{signedIn:true});
  await page.route('**/api/integrations/kite/data',r=>r.fulfill({json:{success:true,data:{
    saved:true,results:[{name:'get_holdings',ok:true,data:[{tradingsymbol:'LICI',exchange:'BSE',
      isin:'SYNTHETIC-001',quantity:100,average_price:400,last_price:390}]}],
  }}}));
  await page.route('**/api/analytics/symbols',r=>r.fulfill({json:{success:true,data:['LICI']}}));
  const observed={source:'YAHOO_LIVE_FUNDAMENTALS',period:'2026-09-30',retrievedAt:'2026-12-26T06:00:00Z'};
  const stock={...analysisFixture(),symbol:'LICI',exchange:'BSE',series:'A',companyName:'Example Life Insurance',
    sector:'Financial Services',industry:'Insurance - Life',marketSession:{asOf:'2026-12-26T06:30:00Z',latestCompletedSession:'2026-12-24'},
    provenance:{origin:'VERIFIED_MARKET'},trading_days:18,start_date:'2026-12-01',end_date:'2026-12-24',
    last_raw_close:390,cagrPct:null,sma50:null,sma200:null,sma252:null,sharpeVsRf65:null,
    currentQuote:{status:'ok',exchange:'BSE',price:390,currency:'INR',session:'2026-12-24',
      tradedAt:'2026-12-24T10:00:00Z',retrievedAt:'2026-12-26T06:00:00Z',source:'Yahoo Finance'},
    fundamentals:{sector:'Financial Services',industry:'Insurance - Life',roe_pct:40.57,pb:2.91,
      metricEvidence:{roe_pct:observed,pb:observed}}};
  await page.route('**/api/analytics/stocks/LICI/10y**',r=>r.fulfill({json:{success:true,data:stock}}));
  await page.goto('/share-market/kite/deep-analysis');
  const summary=page.getByRole('region',{name:'Stock verdict and next step summary'});
  await expect(summary).toContainText('LICI');
  await expect(summary).toContainText('ROE research · 86/100');
  await expect(summary).toContainText('Not an overall rating');
  await expect(summary).toContainText('Research only');
  await expect(page.locator('[aria-controls="analysis-value"]')).toContainText('2.91x');
  await expect(page.locator('[aria-controls="analysis-price"]')).toContainText('Limited history');
  await expect(page.locator('.analysis')).not.toContainText(/\bUnrated\b|\bUnscored\b/i);
  expect(unexpected).toEqual([]);
});
