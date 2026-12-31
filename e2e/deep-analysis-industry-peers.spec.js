import { test, expect } from './fixtures/deepAnalysisTest.js';
import { mockDeepAnalysisBaseline, analysisFixture, baselineHolding } from './fixtures/deepAnalysisBaseline.js';

const classification={industryCode:'IN010102002',group:'Fertilizers & Agrochemicals',industry:'Pesticides & Agrochemicals',sourceUrl:'https://example.com/classification'};
const symbols=['UPL','PIIND','SUMICHEM','NACLIND','IPL','HERANBA','RALLIS'];
for(const width of [390,1440]) {
  test('industry membership survives missing fundamentals at '+width+'px',async({page})=>{
    await page.setViewportSize({width,height:844});
    await mockDeepAnalysisBaseline(page,{signedIn:true});
    await page.route('**/api/integrations/kite/data',r=>r.fulfill({json:{success:true,data:{saved:true,results:[{name:'get_holdings',ok:true,data:[{...baselineHolding(),tradingsymbol:'SHARDACROP',isin:'INE221J01015',exchange:'NSE'}]}]}}}));
    await page.route('**/api/analytics/symbols',r=>r.fulfill({json:{success:true,data:['SHARDACROP']}}));
    await page.route('**/api/analytics/stocks/SHARDACROP/10y**',r=>r.fulfill({json:{success:true,data:{...analysisFixture(),symbol:'SHARDACROP',isin:'INE221J01015',companyName:'Synthetic crop company',sector:'Basic Materials',peerClassification:classification}}}));
    await page.route('**/api/analytics/stocks/peers?**',r=>r.fulfill({json:{success:true,data:symbols.map((symbol,i)=>({symbol,isin:'SYNTHETIC-'+i,exchange:'NSE',found:true,referenceOnly:true,industryMember:true,peerClassification:classification}))}}));
    await page.goto('/share-market/kite/deep-analysis');
    const standing=page.locator('[aria-controls="analysis-standing"]');
    await expect(standing).toContainText('7 identified',{timeout:15000});
    await standing.click();
    const universe=page.getByRole('region',{name:'Industry peer universe'});
    await expect(universe).toBeVisible();
    await expect(universe.getByText('7 direct peers identified')).toBeVisible();
    for(const symbol of symbols) await expect(universe.getByRole('rowheader').filter({hasText:symbol})).toBeVisible();
    for(const symbol of symbols) await expect(universe.getByRole('row',{name:new RegExp('^'+symbol+'\\b')}).getByText('No current metrics',{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('uncached peers fill in without hiding ready peers or blocking stock controls',async({page})=>{
  await mockDeepAnalysisBaseline(page,{signedIn:true});
  await page.route('**/api/integrations/kite/data',r=>r.fulfill({json:{success:true,data:{saved:true,results:[{name:'get_holdings',ok:true,data:[{...baselineHolding(),tradingsymbol:'SHARDACROP',isin:'INE221J01015',exchange:'NSE'}]}]}}}));
  await page.route('**/api/analytics/symbols',r=>r.fulfill({json:{success:true,data:['SHARDACROP']}}));
  await page.route('**/api/analytics/stocks/SHARDACROP/10y**',r=>r.fulfill({json:{success:true,data:{...analysisFixture(),symbol:'SHARDACROP',isin:'INE221J01015',peerClassification:classification}}}));
  const facts={source:'YAHOO_LIVE_FUNDAMENTALS',pb:2,as_of_date:'2026-09-30',fetchedAt:'2026-12-26T05:00:00Z'};
  const ready={symbol:'UPL',isin:'UPL-TEST',exchange:'NSE',found:true,peerClassification:classification,fundamentals:facts,peerRefreshStatus:'complete'};
  const missing={symbol:'HERANBA',isin:'HERANBA-TEST',exchange:'NSE',found:true,peerClassification:classification,referenceOnly:true,peerRefreshStatus:'queued'};
  const failed={symbol:'PIIND',isin:'PIIND-TEST',exchange:'NSE',found:true,peerClassification:classification,referenceOnly:true,peerRefreshStatus:'queued'};
  let releaseRefresh;
  const refreshGate=new Promise(resolve=>{releaseRefresh=resolve;});
  let calls=0;
  await page.route('**/api/analytics/stocks/peers?**',async r=>{
    calls++;
    if(calls===1) return r.fulfill({json:{success:true,data:[ready,missing,failed]}});
    await refreshGate;
    return r.fulfill({json:{success:true,data:[ready,{...missing,referenceOnly:false,peerRefreshStatus:'complete',fundamentals:{...facts,pb:0.62}},{...failed,peerRefreshStatus:'unavailable'}]}});
  });
  try {
    await page.goto('/share-market/kite/deep-analysis');
    const standing=page.locator('[aria-controls="analysis-standing"]');
    await expect(standing).toContainText('3 identified',{timeout:15000});
    await standing.click();
    const universe=page.getByRole('region',{name:'Industry peer universe'});
    await expect(universe.getByRole('row',{name:/^UPL\b/})).toContainText('2x');
    await expect(universe.getByRole('row',{name:/^HERANBA\b/})).toContainText('Fetching metrics');
    await expect(universe.getByText('Updating 2 peer(s) in the background.',{exact:false})).toBeVisible();
    await expect(page.getByRole('combobox',{name:'Search Indian stocks by ticker, company name, ISIN or BSE code'})).toBeEnabled();
    releaseRefresh();
    await expect(universe.getByRole('row',{name:/^HERANBA\b/})).toContainText('0.62x',{timeout:15000});
    await expect(universe.getByRole('row',{name:/^UPL\b/})).toContainText('2x');
    await expect(universe.getByRole('row',{name:/^PIIND\b/})).toContainText('Refresh unsuccessful');
    await expect(universe.getByText('2 with current metrics',{exact:false})).toBeVisible();
  } finally { releaseRefresh(); }
});

for(const width of [390,1440]) test('Thermax direct peers and sourced related businesses remain visible at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:844});
  await mockDeepAnalysisBaseline(page,{signedIn:true});
  const thermal={industryCode:'IN070203001',group:'Electrical Equipment',industry:'Heavy Electrical Equipment',sourceUrl:'https://example.com/thermal'};
  const direct=['BHEL','ENRIN','TRITURBINE','GVPIL','ABB','SIEMENS','CGPOWER','POWERINDIA','GVT&D'];
  const related=['ISGEC','JNKINDIA'];
  await page.route('**/api/integrations/kite/data',r=>r.fulfill({json:{success:true,data:{saved:true,results:[{name:'get_holdings',ok:true,data:[{...baselineHolding(),tradingsymbol:'THERMAX',isin:'INE152A01029',exchange:'NSE'}]}]}}}));
  await page.route('**/api/analytics/symbols',r=>r.fulfill({json:{success:true,data:['THERMAX']}}));
  await page.route('**/api/analytics/stocks/THERMAX/10y**',r=>r.fulfill({json:{success:true,data:{...analysisFixture(),symbol:'THERMAX',isin:'INE152A01029',companyName:'Thermax',peerClassification:thermal}}}));
  await page.route('**/api/analytics/stocks/peers?**',r=>r.fulfill({json:{success:true,data:[
    ...direct.map((symbol,i)=>({symbol,isin:'D-'+i,exchange:'NSE',found:true,referenceOnly:true,peerClassification:thermal})),
    ...related.map((symbol,i)=>({symbol,isin:'R-'+i,exchange:'NSE',found:true,referenceOnly:true,relatedPeer:true,benchmarkPeer:true,benchmarkSourceUrl:'https://example.com/benchmark'}))
  ]}}));
  await page.goto('/share-market/kite/deep-analysis');
  const standing=page.locator('[aria-controls="analysis-standing"]');
  await expect(standing).toContainText('9 identified',{timeout:15000});
  await standing.click();
  const universe=page.getByRole('region',{name:'Industry peer universe'});
  await expect(universe.getByText('9 direct peers identified')).toBeVisible();
  for(const symbol of [...direct,...related]) await expect(universe.getByRole('rowheader').filter({hasText:symbol})).toBeVisible();
  for(const symbol of related) await expect(universe.getByRole('rowheader').filter({hasText:symbol})).toContainText('Related · context only');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
