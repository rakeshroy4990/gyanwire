import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockDeepAnalysisBaseline, analysisFixture } from './fixtures/deepAnalysisBaseline.js';

async function open(page, kind) {
  const unexpected = await mockDeepAnalysisBaseline(page, { signedIn: true });
  const calls = [];
  page.on('request', req => { if (req.url().includes('/api/')) calls.push(new URL(req.url()).pathname); });
  await page.route('**/api/analytics/stocks/HDFCBANK/10y**', r => r.fulfill({ json: { success: true, data: analysisFixture(kind) } }));
  if (kind === 'failedPeers') await page.route('**/api/analytics/stocks/peers**', r => r.fulfill({status:503,json:{success:false}}));
  await page.goto('/share-market/kite/deep-analysis');
  return {unexpected, calls};
}
for (const [width,height] of [[1440,900],[709,828],[390,844],[320,720]]) {
  test('compact stock view '+width, async ({page},testInfo)=>{
    await page.setViewportSize({width,height});
    const start=Date.now();
    const {unexpected,calls}=await open(page,'complete');
    const decision=page.getByRole('region',{name:'Stock verdict and next step summary'});
    await expect(decision).toBeVisible();
    const elapsed=Date.now()-start;
    const region=page.getByRole('region',{name:'Deep Analysis Stock Strategy'});
    const metrics=await region.evaluate(el=>({words:el.innerText.trim().split(/\s+/).length,height:el.offsetHeight,
      overflow:document.documentElement.scrollWidth-innerWidth}));
    await testInfo.attach('baseline',{body:JSON.stringify({metrics,calls,elapsed}),contentType:'application/json'});
    await page.screenshot({path:testInfo.outputPath('stock.png'),fullPage:true});
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    const rows=page.locator('.analysis-row');
    await expect(rows.first()).toBeVisible();
    const row=rows.nth(width===1440?2:0);
    if(width!==320) {
      await row.scrollIntoViewIfNeeded();
      // getBoundingClientRect can return fractional CSS pixels after scrollIntoViewIfNeeded.
      expect(await row.evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(height + 1);
    }
    const count=calls.length;
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('aria-expanded','true');
    await rows.nth(1).click();
    await expect(rows.first()).toHaveAttribute('aria-expanded','false');
    expect(calls.length).toBe(count);
    expect(unexpected).toEqual([]);
  });
}
for (const kind of ['partial','empty','inactive','ambiguous','failedPeers','noQuote']) {
  test('isolated '+kind,async({page})=>{
    const {unexpected}=await open(page,kind);
    if(kind==='ambiguous') await expect(page.getByText(/Select a specific exchange/)).toBeVisible();
    else if(kind==='failedPeers') await expect(page.getByRole('button',{name:'Retry peers'})).toBeVisible();
    else {
      await expect(page.getByText('Business growth',{exact:true}).first()).toBeVisible();
      await expect(page.getByRole('region',{name:/Price zones for buying/})).toHaveCount(0);
    }
    expect(unexpected).toEqual([]);
  });
}

test('holding picker replaces stale search text and closes after selection',async({page})=>{
  const {unexpected}=await open(page,'complete');
  const search=page.getByRole('combobox',{name:/Search Indian stocks/});
  await search.fill('XX');
  const holdings=page.getByRole('list',{name:'Top 5 portfolio holdings by invested amount'});
  const holding=holdings.getByRole('button',{name:/^HDFCBANK(?:\s|$)/});
  await holding.click();
  await expect(search).toHaveValue('HDFCBANK');
  await expect(page.getByRole('listbox',{name:'Stock suggestions'})).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('growth opens without refetching the stock and all tools stay reachable',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const {unexpected,calls}=await open(page,'complete');
  await page.getByRole('button',{name:/^Business growth/}).click();
  await page.getByRole('button',{name:'All growth periods and sources'}).click();
  await expect(page.getByRole('region',{name:'Financial growth analysis'})).toBeVisible();
  await page.getByRole('button',{name:'Back to stock plan'}).click();
  expect(calls.filter(path=>path.endsWith('/10y'))).toHaveLength(1);
  await page.getByRole('button',{name:'Tools +'}).click();
  await expect(page.getByRole('tablist',{name:'Deep Analysis sections'}).getByRole('tab')).toHaveCount(7);
  expect(unexpected).toEqual([]);
});
