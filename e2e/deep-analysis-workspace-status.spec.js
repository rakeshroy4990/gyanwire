import { test, expect } from './fixtures/deepAnalysisTest.js';

const fixture='/__fixtures__/workspace-status.html';
async function tab(page,name) {
  const target=page.getByRole('tab',{name,exact:true});
  if(!await target.isVisible()) await page.getByRole('button',{name:'Tools +',exact:true}).click();
  await target.click();
}
async function checkWidth(page,width) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  for(const badge of await page.locator('.da-status:visible').all()) {
    await expect(badge).toHaveAttribute('aria-label',/^(Favourable|Needs review|Concern|Critical risk|Information|Projection|Insufficient data):/);
  }
}
test.describe('Stages 6 and 7: remaining workspace and cross-stock statuses',()=>{
  for(const width of [320,390,430,1280,1440]) test('all workspace tabs at '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto(fixture);
    await tab(page,'Portfolio');
    const positive=page.getByRole('button',{name:/Synthetic positive Large company/});
    await expect(positive.locator('[data-label="Average Total Return"] .da-status')).toHaveAttribute('data-da-status','positive');
    await expect(positive.locator('[data-label="Typical Yearly Swing"] .da-status')).toHaveAttribute('data-da-status','weak');
    await expect(page.getByRole('button',{name:/Synthetic sparse Small company/}).locator('[data-label="Average Total Return"] .da-status')).toHaveAttribute('data-da-status','unknown');
    await positive.press('Enter');
    await expect(positive).toHaveAttribute('aria-expanded','true');
    await expect(page.getByRole('img',{name:'Insufficient data: Unavailable'}).first()).toBeVisible();
    await expect(page.getByRole('img',{name:/Forecast values hidden/})).toBeVisible();
    const analyticsCalls=await page.evaluate(()=>window.fixtureCalls.filter(path=>path.startsWith('/api/analytics/')).length);
    await page.getByRole('button',{name:'Show fixture values'}).click();
    await expect(page.getByRole('img',{name:'Concern: Projected downside'})).toBeVisible();
    await page.getByRole('button',{name:'Hide fixture values'}).click();
    await expect(page.getByRole('img',{name:/Forecast values hidden/})).toBeVisible();
    expect(await page.evaluate(()=>window.fixtureCalls.filter(path=>path.startsWith('/api/analytics/')).length)).toBe(analyticsCalls);
    await checkWidth(page,width);
    await tab(page,'Find Strong Stocks');
    const row=page.getByRole('row',{name:/Company CAMS|^CAMS /});
    const growth=row.locator('[data-label="Sales Growth / Yr"] .da-status');
    await expect(growth).toHaveAttribute('data-da-status','positive');
    await page.getByRole('spinbutton',{name:'Min yearly sales growth (%)'}).fill('30');
    await expect(growth).toHaveAttribute('data-da-status','positive');
    await page.getByRole('button',{name:'Find Stocks',exact:true}).click();
    await expect(growth).toHaveAttribute('data-da-status','mixed');
    await expect(page.getByRole('row',{name:/Company OLECTRA|^OLECTRA /}).locator('[data-label="Debt Level"] .da-status')).toHaveAttribute('data-da-status','unknown');
    await checkWidth(page,width);
    await tab(page,'Ask AI & Market Mood');
    await expect(page.getByRole('img',{name:'Concern: Weak & Cautious'})).toBeVisible();
    await page.getByText('See drivers',{exact:true}).click();
    await expect(page.getByRole('img',{name:/Concern: 25.0/})).toBeVisible();
    await page.getByRole('button',{name:'Get Plain-English Answer'}).click();
    await expect(page.getByRole('img',{name:/Not enough verified data/})).toBeVisible();
    await checkWidth(page,width);
    await tab(page,'Test a Strategy');
    await page.getByRole('button',{name:'Run Synthetic Example'}).click();
    await expect(page.getByRole('img',{name:/Projection: Synthetic/})).toBeVisible();
    await expect(page.getByRole('img',{name:'Concern: -55.0%'})).toBeVisible();
    await page.getByRole('button',{name:'Run Historical Test'}).click();
    await expect(page.getByRole('img',{name:'Concern: -12.0%',exact:true})).toBeVisible();
    await checkWidth(page,width);
    await tab(page,'Taxes & Privacy');
    await expect(page.getByRole('img',{name:/Information: .*Hash recorded/})).toBeVisible();
    await expect(page.getByRole('img',{name:'Insufficient data: Hash unavailable'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Delete All My Saved Data'})).toBeVisible();
    await checkWidth(page,width);
    await page.getByRole('button',{name:'Switch fixture theme'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await checkWidth(page,width);
  });
  test('stock selection updates evidence for ten synthetic listings, not stale prior stocks',async({page})=>{
    await page.setViewportSize({width:1280,height:900});
    await page.goto(fixture);
    const search=page.getByRole('combobox',{name:/Search Indian stocks/});
    for(const symbol of ['HDFCBANK','YESBANK','CAMS','THERMAX','CUMMINSIND','OLECTRA','HAL','LICI','SILVERBEES','BSEONLY']) {
      await search.fill(symbol);
      await page.getByRole('option',{name:new RegExp('^'+symbol+' ')}).click();
      const hero=page.getByRole('region',{name:'Stock verdict and next step summary'});
      await expect(hero.locator('.hero-card__meta')).toContainText(symbol);
      await expect(hero.locator('.status-pill--action')).toHaveAttribute('data-da-status','unknown');
      await checkWidth(page,1280);
    }
  });
});
