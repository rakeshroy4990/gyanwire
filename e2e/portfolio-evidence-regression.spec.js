import { test, expect } from '@playwright/test';
import { ratingEvidence } from './fixtures/ratingEvidence.js';
import { mockSignedIn } from './fixtures/mockApi.js';

const ok = data => ({status:200,contentType:'application/json',body:JSON.stringify({success:true,data})});
const holdings = [
  {tradingsymbol:'HELD',exchange:'NSE',isin:'INE000A01001',quantity:100,average_price:80,last_price:100,pnl:2000},
  ...Array.from({length:41},(_,i)=>({tradingsymbol:'BOOK'+i,exchange:'NSE',quantity:10,average_price:50,last_price:80,pnl:300})),
];
async function setup(page) {
  await mockSignedIn(page);
  await page.route('**/api/integrations/kite/**',r=>r.fulfill(ok({connected:true})));
  await page.route('**/api/integrations/kite/data',r=>r.fulfill(ok({saved:true,savedAt:new Date().toISOString(),results:[{name:'get_holdings',ok:true,data:holdings}]})));
  await page.route('**/api/integrations/tickertape/**',r=>r.fulfill(ok({holdings:[]})));
  await page.route('**/api/stocks/**',r=>r.fulfill(ok({})));
  await page.route('**/api/analytics/**',r=>r.fulfill(ok({})));
}

test('diversification drawer never pads slots with unrated, weak or existing stocks', async ({page})=>{
  await setup(page);
  let calls = 0;
  await page.route('**/api/analytics/recommendations?**',r=>{
    calls++;
    expect(new URL(r.request().url()).searchParams.get('exclude')).toContain('HELD');
    return r.fulfill(ok({results:[
      {symbol:'HELD',overallRating:99},{symbol:'WEAK',overallRating:70},{symbol:'MISSING',overallRating:null},
      {symbol:'GOOD',companyName:'Good Company',sector:'Consumer Cyclical',overallRating:82,ratingEvidence:ratingEvidence('GOOD')},
      {symbol:'UNVERIFIED',overallRating:99},
    ]}));
  });
  await page.goto('/share-market/kite');
  const card = page.getByRole('button',{name:/See the position-size scenario/});
  await expect(card).toBeVisible();
  await card.click();
  const drawer = page.getByRole('dialog',{name:'Position-size illustration'});
  await expect(drawer).toContainText('1 stock passed the checks');
  await expect(drawer.getByText('GOOD',{exact:true})).toBeVisible();
  await expect(drawer).not.toContainText('WEAK');
  await expect(drawer).not.toContainText('MISSING');
  await expect(drawer).not.toContainText('HELD');
  await expect(drawer).not.toContainText('UNVERIFIED');
  await expect(drawer).toContainText('Deep Analysis 86/100');
  await expect(drawer.getByRole('link',{name:/GOOD/})).toHaveAttribute('href',/deep-analysis\?symbol=GOOD/);
  expect(calls).toBe(1);
});

test('sector lookup covers all 42 holdings in one directory batch and preserves unknown coverage', async ({page})=>{
  await setup(page);
  let requested;
  await page.route('**/api/analytics/portfolio/directory',r=>{
    requested=r.request().postDataJSON().symbols;
    return r.fulfill(ok([{symbol:'HELD',exchange:'NSE',isin:'INE000A01001',sector:'Financial Services'}]));
  });
  await page.goto('/share-market/kite?panel=sectors');
  await expect(page.getByText('Financial Services',{exact:true})).toBeVisible();
  await expect(page.getByText('Unclassified',{exact:true})).toBeVisible();
  await expect(page.getByText(/of priced holdings mapped by market directory/)).toBeVisible();
  expect(requested).toHaveLength(42);
});

test('ratings service failure does not silently substitute a stock list', async ({page})=>{
  await setup(page);
  await page.route('**/api/analytics/recommendations?**',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,message:'Ratings unavailable'})}));
  await page.goto('/share-market/kite?panel=add');
  await expect(page.getByText('Ratings unavailable',{exact:false})).toBeVisible();
  await expect(page.getByRole('link',{name:'Review in Deep Analysis'})).toHaveCount(0);
});
