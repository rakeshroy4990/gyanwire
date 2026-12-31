import {test,expect} from './fixtures/deepAnalysisTest.js';
import {mockDeepAnalysisBaseline,analysisFixture} from './fixtures/deepAnalysisBaseline.js';
async function open(page,symbol='CAMS') {
  await mockDeepAnalysisBaseline(page,{signedIn:true});
  const ok=(r,data)=>r.fulfill({json:{success:true,data}});
  const other={...analysisFixture(),symbol,listingId:102,isin:'OTHER',companyName:'Second company'};
  await page.route('**/api/analytics/stocks/HDFCBANK/10y**',r=>ok(r,analysisFixture()));
  await page.route('**/api/analytics/symbols/resolve**',r=>ok(r,{matches:[other,{...other,exchange:'BSE',listingId:103}]}));
  await page.route('**/api/analytics/stocks/'+symbol+'/10y**',r=>ok(r,other));
  await page.goto('/share-market/kite/deep-analysis');
  await expect(page.locator('.analysis-row').first()).toBeVisible();
  await page.getByText('Compare stocks',{exact:true}).click();
  return page.getByRole('region',{name:'Stock comparison',exact:true});
}
test('P0 selection, dismissal, duplicate listing, single analysis and back',async({page})=>{
  const panel=await open(page);
  const box=panel.getByRole('combobox',{name:'Add stock'});
  await box.fill('CAM');
  await expect(panel.getByRole('option',{name:/CAMS/})).toHaveCount(2);
  await box.press('Escape');
  await expect(panel.getByRole('option',{name:/CAMS/})).toHaveCount(0);
  await box.fill('CAMS');
  await expect(panel.getByRole('option',{name:/CAMS/})).toHaveCount(2);
  await panel.locator('strong').first().click();
  await expect(panel.getByRole('option',{name:/CAMS/})).toHaveCount(0);
  await box.fill('CAM');
  await expect(panel.getByRole('option',{name:/CAMS/})).toHaveCount(2);
  await box.press('ArrowDown'); await box.press('Enter');
  await expect(panel).toContainText('2 of 2 analysed');
  await box.fill('CAM');
  await panel.getByRole('option',{name:/CAMS/}).last().click();
  await expect(panel).toContainText('Already selected');
  await panel.getByText('Analyse CAMS',{exact:true}).click();
  await page.getByRole('button',{name:'Compare stocks'}).click();
  await expect(panel).toContainText('2 of 2 analysed');
  await panel.getByRole('button',{name:'Remove CAMS'}).click();
  await expect(panel).toContainText('1 of 1 analysed');
  await panel.getByText('Clear').click();
  await expect(panel).toContainText('0 of 0 analysed');
});
test('P0 partial failure and per-stock retry',async({page})=>{
  const panel=await open(page);
  await page.route('**/api/analytics/stocks/CAMS/10y**',r=>r.fulfill({status:503,json:{success:false}}),{times:1});
  await panel.getByRole('combobox',{name:'Add stock'}).fill('CAM');
  await panel.getByRole('option',{name:/CAMS/}).first().click();
  await expect(panel).toContainText('1 of 2 analysed');
  await panel.getByText('Retry CAMS').click();
  await expect(panel).toContainText('2 of 2 analysed');
});
test('P1 rank, evidence and two-stock comparison survive sorting',async({page})=>{
  const panel=await open(page);
  await panel.getByRole('combobox',{name:'Add stock'}).fill('CAM');
  await panel.getByRole('option',{name:/CAMS/}).first().click();
  await expect(panel).toContainText('2 of 2 analysed');
  const before=await panel.locator('.name strong').allTextContents();
  await panel.getByLabel('Sort by').selectOption('drawdown');
  expect((await panel.locator('.name strong').allTextContents()).sort()).toEqual(before.sort());
  await panel.getByLabel('Compare CAMS').check();
  await panel.getByLabel('Compare HDFCBANK').check();
  const head=panel.getByRole('region',{name:'Head to head'});
  await expect(head).toContainText('CAMS');
  await expect(head).toContainText('HDFCBANK');
  await head.getByText('Close details').click();
  await expect(head).toHaveCount(0);
});
test('P2 missing quotes and cash cannot produce a winner',async({page})=>{
  const panel=await open(page);
  await panel.getByText('Choose one').click();
  await expect(panel.getByRole('region',{name:'Purchase decision'})).toHaveCount(0);
  await page.getByRole('button',{name:'Show values',exact:true}).click();
  await panel.getByLabel('Add stock',{exact:true}).fill('CAM');
  await panel.getByRole('option',{name:/CAMS/}).first().click();
  await expect(panel).toContainText('Wait · No eligible purchase');
  await expect(panel).toContainText('Refresh verified price and history');
});
test('P3 allocation, simulation, privacy and no extra stock requests',async({page})=>{
  let calls=0;
  page.on('request',r=>{if(r.url().includes('/10y?'))calls++;});
  const panel=await open(page);
  await page.getByRole('button',{name:'Show values',exact:true}).click();
  await panel.getByLabel('Add stock',{exact:true}).fill('CAM');
  await panel.getByRole('option',{name:/CAMS/}).first().click();
  await expect(panel).toContainText('2 of 2 analysed');
  const before=calls;
  await panel.getByText('Split my money',{exact:true}).click();
  await panel.getByText('Simulate',{exact:true}).click();
  await expect(panel).toContainText('Wait · No purchases');
  await panel.getByLabel('Available cash (₹)').fill('0');
  await expect(panel).toContainText('Usable ₹0');
  expect(calls).toBe(before);
});
test('P4 missing aligned history blocks sizing and identifies stress scope',async({page})=>{
  const panel=await open(page);
  await page.getByRole('button',{name:'Show values',exact:true}).click();
  await panel.getByLabel('Add stock',{exact:true}).fill('CAM');
  await panel.getByRole('option',{name:/CAMS/}).first().click();
  await panel.getByText('Split my money',{exact:true}).click();
  await panel.getByText('Simulate',{exact:true}).click();
  await expect(panel).toContainText('Need 126');
  await expect(panel).toContainText('Selected basket only');
  await expect(panel).toContainText('Market −20%');
  await expect(panel).toContainText('Joint risk unresolved');
});
for(const width of [360,390,768,1440]) test('P5 worked split, retry, limits and account isolation at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto('/__fixtures__/comparison.html');
  const click=label=>page.getByText(label,{exact:true}).click();
  const fill=(name,value)=>page.getByRole('spinbutton',{name}).fill(String(value));
  await click('Add from holdings');
  await click('BETA NSE');
  await click('GAMMA NSE');
  await click('Split my money');
  await expect(page.getByText('Retry GAMMA')).toBeVisible();
  const preview=page.getByRole('region',{name:'Allocation preview'});
  await expect(preview).toHaveCount(0);
  await click('Retry GAMMA');
  await click('Simulate');
  await fill('Portfolio value',1000000);
  await fill('Estimated charge',100);
  for(const text of ['Invest ₹70,000','50 shares at ₹800','20 shares at ₹1,500','Unallocated ₹29,900'])
    await expect(preview).toContainText(text);
  await click('Choose one');
  await expect(page.getByRole('region',{name:'Purchase decision'})).toContainText('Best fit for new money · BETA');
  await click('Split my money');
  await fill('Optional maximum loss',10000);
  await expect(preview).toContainText('Invest ₹49,600');
  await expect(page.locator('p').filter({hasText:'Market −20%'})).toContainText('₹9,920');
  for(const [drop,status] of [[5,'mixed'],[10,'mixed'],[20,'weak'],[30,'weak'],[50,'critical']]){
    const shock=page.locator('.stress p').filter({hasText:'Market −'+drop+'%'});
    await expect(shock.locator('[data-da-status="'+status+'"]')).toBeVisible();
  }
  await expect(preview.locator('[data-da-status="forecast"]').first()).toBeVisible();
  await expect(preview).toContainText('2.56%');
  await click('Toggle private values');
  await expect(preview).toHaveCount(0);
  await expect(page.getByText('Personal allocation and risk results hidden.',{exact:true})).toBeVisible();
  await expect(page.locator('.stress')).toHaveCount(0);
  await click('Toggle private values');
  await expect(preview).toContainText('Invest ₹49,600');
  await expect(page.getByText('Requests 10',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
  await click('Switch synthetic account');
  await expect(page.getByRole('button',{name:'Remove BETA'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Remove ALPHA'})).toHaveCount(0);
  await expect(preview).toHaveCount(0);
});
for(const width of [360,390,768,1440]) test('Comparison stays inline with search at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto('/__fixtures__/comparison-entry.html');
  const compare=page.getByRole('button',{name:'Compare stocks'});
  const search=page.getByRole('combobox',{name:/Search Indian stocks/});
  await expect(compare).toBeVisible();
  const [field,button]=await Promise.all([search.boundingBox(),compare.boundingBox()]);
  expect(Math.abs(button.y-field.y)).toBeLessThan(2);
  expect(button.width).toBeLessThan(field.width);
  expect(button.height).toBe(field.height);
  await compare.click();
  await expect(page.getByRole('region',{name:'Stock comparison',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await expect(compare).toBeVisible();
});
for(const width of [390,1440]) test('Research rank explains score and weights at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto('/__fixtures__/comparison.html?research=1');
  await page.getByText('Add from holdings',{exact:true}).click();
  await page.getByText('BETA NSE',{exact:true}).click();
  const panel=page.getByRole('region',{name:'Stock comparison',exact:true});
  await expect(panel).toContainText('Research rank 1 of 2');
  await expect(panel).toContainText('Research rank 2 of 2');
  await expect(panel).toContainText('ALPHA leads BETA by');
  await expect(panel).toContainText('25.9% weight');
  await expect(panel).toContainText('Company financials and valuation are excluded');
  await panel.getByText('See exact scoring calculation',{exact:true}).first().click();
  await expect(panel.locator('details[open] table').first()).toBeVisible();
  await expect(panel.locator('details[open] table').first()).toContainText('Points');
  await expect(panel.locator('.factor [data-da-status="weak"]').first()).toContainText('30/100');
  await expect(panel.locator('.factor [data-da-status="positive"]').first()).toContainText('70/100');
  await panel.getByText('Choose one',{exact:true}).click();
  await expect(panel).toContainText('Wait · No eligible purchase');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
});
for(const width of [390,1440]) test('Side-by-side scores, dividends, rank order and privacy at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto('/__fixtures__/comparison.html?matrix=1');
  await page.getByText('Add from holdings',{exact:true}).click();
  await page.getByText('BETA NSE',{exact:true}).click();
  const table=page.getByRole('region',{name:'Side-by-side stock scorecard'});
  await expect(table.getByRole('columnheader',{name:'ALPHA NSE'})).toBeVisible();
  await expect(table.getByRole('columnheader',{name:'BETA NSE'})).toBeVisible();
  for(const label of ['Overall score','Business growth','Financial health','Valuation','Price & risk','Portfolio exposure','1-year outlook','Dividend yield','Dividend / share','Annual dividend income','Final rank'])
    await expect(table.getByRole('rowheader',{name:label,exact:true})).toBeVisible();
  await expect(table.locator('tr[data-metric="standing"] [data-da-status="weak"]')).toContainText('#4 of 4');
  await expect(table.locator('tr[data-metric="standing"] [data-da-status="positive"]')).toContainText('#1 of 4');
  await expect(table.locator('tr[data-metric="payout"]')).toContainText('₹20.00');
  await expect(table.locator('tr[data-metric="payout"]')).toContainText('₹0.00');
  await expect(table.locator('tr[data-metric="income"]')).toContainText('₹2,000.00');
  await expect(table.locator('tr[data-metric="exposure"]')).toContainText('Above configured limit');
  await expect(table.locator('tr[data-metric="exposure"]')).toContainText('Approaching limit');
  await expect(table.locator('tr[data-metric="rank"]')).toContainText('#2');
  await expect(page.getByText('Dividend requests 2',{exact:true})).toBeVisible();
  await page.getByLabel('Sort by').selectOption('drawdown');
  await page.getByText('Toggle private values').click();
  await expect(table.locator('tr[data-metric="income"]')).not.toContainText('₹2,000.00');
  await expect(table.locator('tr[data-metric="exposure"]')).toContainText('Portfolio values hidden');
  await expect(table.locator('tr[data-metric="exposure"]')).not.toContainText('10.00%');
  await expect(table.locator('tr[data-metric="payout"]')).toContainText('₹20.00');
  await expect(page.getByText('Dividend requests 2',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
});

for(const width of [320,390,430,1280,1440]) test('Stage 5 consistent severity, comparable leader, privacy and profile at '+width,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/__fixtures__/comparison.html?matrix=1');
  await page.getByText('Add from holdings',{exact:true}).click();
  await page.getByRole('button',{name:'BETA NSE',exact:true}).click();
  const matrix=page.getByRole('region',{name:'Side-by-side stock scorecard'});
  const metric=id=>matrix.locator('tr[data-metric="'+id+'"]');
  await expect(metric('drawdown').locator('[data-da-status="critical"]')).toContainText('-55.00%');
  await expect(metric('volatility').locator('[data-da-status="mixed"]')).toContainText('27.00%');
  await expect(metric('finance')).toContainText('Highest comparable score');
  await expect(metric('value').locator('[data-da-status="weak"]').first()).toContainText('42/100');
  await expect(metric('growth').locator('[data-da-status="unknown"]')).toHaveCount(2);
  await expect(metric('exposure').locator('[data-da-status="critical"]')).toContainText('Above configured limit');
  await expect(metric('exposure').locator('[data-da-status="mixed"]')).toContainText('Approaching limit');
  await page.getByLabel('Risk profile').selectOption('balanced');
  await expect(metric('exposure').locator('[data-da-status="critical"]')).toHaveCount(0);
  await expect(metric('exposure').locator('[data-da-status="mixed"]')).toContainText('Approaching limit');
  await page.getByLabel('Sort by').selectOption('drawdown');
  await expect(matrix.getByRole('columnheader',{name:'BETA NSE'})).toBeVisible();
  await expect(metric('rank').locator('td').first()).toContainText('#2');
  await page.getByText('Toggle private values',{exact:true}).click();
  await expect(metric('exposure').locator('[data-da-status="unknown"]')).toHaveCount(2);
  await expect(metric('exposure')).not.toContainText('configured cap');
  await expect(metric('income')).not.toContainText('₹2,000.00');
  await expect(metric('payout')).toContainText('₹20.00');
  await expect(metric('drawdown').locator('[data-da-status="critical"]')).toHaveCount(1);
  await page.getByText('Switch theme',{exact:true}).click();
  await expect(page.getByText('Dividend requests 2',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
});

// Exercise the real Deep Analysis route, not just the isolated comparison card.
// A control in the DOM is insufficient: it must fit in the viewport and receive pointer events.
async function expectReachableSearch(panel) {
  const search=panel.getByRole('combobox',{name:'Add stock',exact:true});
  await expect(search).toBeVisible();
  await expect(search).toBeInViewport({ratio:1});
  await expect(search).toBeEditable();
  await expect.poll(()=>search.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
    return rect.width>=180 && rect.height>=40 && hit===el;
  })).toBe(true);
  return search;
}

for(const {width,layout,holdingCount} of [
  {width:320,layout:'compact',holdingCount:42},
  {width:390,layout:'compact',holdingCount:42},
  {width:768,layout:'compact',holdingCount:42},
  {width:1440,layout:'compact',holdingCount:42},
  {width:390,layout:'compact',holdingCount:0},
  {width:1440,layout:'classic',holdingCount:0},
]) test(`Regression: comparison search is reachable and adds non-holdings at ${width}px (${layout}, ${holdingCount} holdings)`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await mockDeepAnalysisBaseline(page,{signedIn:true});
  const ok=(r,data)=>r.fulfill({json:{success:true,data}});
  const bank=analysisFixture();
  const holdings=Array.from({length:holdingCount},(_,i)=>({
    tradingsymbol:i===0?'HDFCBANK':`HOLDING${i}`,isin:i===0?bank.isin:`HOLDING-ISIN-${i}`,
    exchange:'NSE',quantity:i===0?100:1,average_price:700,last_price:800,
  }));
  const cams={...bank,symbol:'CAMS',listingId:102,isin:'SYNTHETIC-CAMS',companyName:'Example Asset Services'};
  const reliance={...bank,symbol:'RELIANCE',exchange:'BSE',listingId:103,isin:'INE999Z01019',companyName:'Example Industries'};
  const queries=[];
  const listingBriefRequests=[];
  await page.route('**/api/integrations/kite/data',r=>ok(r,{saved:true,results:[{name:'get_holdings',ok:true,data:holdings}]}));
  await page.route('**/api/analytics/stocks/HDFCBANK/10y**',r=>ok(r,bank));
  await page.route('**/api/analytics/stocks/CAMS/10y**',r=>ok(r,cams));
  await page.route('**/api/analytics/stocks/RELIANCE/10y**',r=>ok(r,reliance));
  // BSE uses a listing-scoped GET, not the NSE ticker-only POST fixture.
  await page.route('**/api/integrations/tickertape/brief/listing?**',r=>{
    const identity=Object.fromEntries(new URL(r.request().url()).searchParams);
    listingBriefRequests.push({method:r.request().method(),...identity});
    if(r.request().method()!=='GET' || identity.symbol!==reliance.symbol ||
      identity.listingId!==String(reliance.listingId) || identity.isin!==reliance.isin) {
      return r.fulfill({status:400,json:{success:false,message:'Unexpected BSE listing identity'}});
    }
    return ok(r,{holdings:[]});
  });
  await page.route('**/api/analytics/symbols/resolve**',r=>{
    const q=new URL(r.request().url()).searchParams.get('q');
    queries.push(q);
    return ok(r,{matches:q==='CAM'?[cams]:q==='Example Industries'?[reliance]:[]});
  });
  await page.goto('/share-market/kite/deep-analysis'+(layout==='classic'?'?layout=classic':''));
  if(holdingCount){
    await expect(page.locator('.holding-pill').filter({hasText:'HDFCBANK'})).toBeVisible();
    await expect(page.locator('.analysis-row').first()).toBeVisible();
  }
  const entry=page.getByRole('button',{name:'Compare stocks',exact:true});
  await entry.click();
  const panel=page.getByRole('region',{name:'Stock comparison',exact:true});
  const box=await expectReachableSearch(panel);
  const clear=panel.getByRole('button',{name:'Clear',exact:true});
  if(await clear.isVisible()) await clear.click();
  await expect(panel.locator('.count')).toHaveText('0/10');
  if(holdingCount){
    const holdingPicker=panel.getByText('Add from holdings',{exact:true});
    await holdingPicker.click();
    await expect(panel.locator('.holding-list button')).toHaveCount(holdingCount);
    await expectReachableSearch(panel);
    await panel.getByRole('button',{name:'Collapse details',exact:true}).click();
    await expectReachableSearch(panel);
    await holdingPicker.click();
  }else await expect(panel.getByText('Add from holdings',{exact:true})).toHaveCount(0);
  await box.click();
  await box.fill('CAM');
  const camsOption=panel.getByRole('option',{name:/CAMS · NSE/});
  await expect(camsOption).toBeInViewport();
  await camsOption.click();
  await expect(panel.getByRole('button',{name:'Remove CAMS',exact:true})).toBeVisible();
  await expect(box).toHaveValue('');
  await expectReachableSearch(panel);
  await box.fill('Example Industries');
  await expect(panel.getByRole('option',{name:/RELIANCE · BSE/})).toBeVisible();
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(panel.getByRole('button',{name:'Remove RELIANCE',exact:true})).toBeVisible();
  await expect(panel).toContainText('2 of 2 analysed');
  expect(queries).toEqual(expect.arrayContaining(['CAM','Example Industries']));
  expect(listingBriefRequests).toEqual([{method:'GET',symbol:reliance.symbol,listingId:String(reliance.listingId),isin:reliance.isin}]);
  await panel.getByRole('button',{name:'Split my money',exact:true}).click();
  await expectReachableSearch(panel);
  await panel.getByRole('button',{name:'Back',exact:true}).click();
  await entry.click();
  await expectReachableSearch(panel);
  await expect(panel.locator('.count')).toHaveText('2/10');
  await clear.click();
  await expect(panel.locator('.count')).toHaveText('0/10');
  await expectReachableSearch(panel);
});
