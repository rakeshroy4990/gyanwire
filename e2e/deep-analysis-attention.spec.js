import {test,expect} from './fixtures/deepAnalysisTest.js';
for (const width of [320,390,430,1280,1440]) {
  test('priorities, evidence and status counts at '+width,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto('/__fixtures__/analysis-status.html');
    const priorities=page.getByRole('region',{name:'Analysis priorities'});
    const first=priorities.locator('.priority').first();
    await expect(priorities.locator('.priority')).toHaveCount(3);
    await expect(first).toContainText('Price & risk');
    await page.getByRole('button',{name:'Toggle severe drawdown'}).click();
    await expect(first).toContainText('Severe historical decline');
    await expect(priorities.locator('.attention-count[data-da-status="critical"]')).toContainText('1');
    await expect(page.locator('[aria-controls="analysis-price"]')).toHaveAttribute('data-da-status','critical');
    await expect(page.locator('[aria-controls="analysis-price"] .da-status').first()).toHaveAttribute('data-da-status','weak');
    await first.click();
    await expect(page.locator('#analysis-price')).toBeFocused();
    await expect(page.locator('#analysis-price .risk-detail')).toContainText('−84.0%');
    await page.keyboard.press('Escape');
    await expect(first).toBeFocused();
    await expect(page.locator('#analysis-price')).toBeHidden();
    await priorities.getByRole('button',{name:/Show all/}).click();
    await expect(priorities.locator('.priority')).toHaveCount(5);
    await page.getByRole('button',{name:'Toggle peer availability'}).click();
    await expect(priorities.locator('.attention-count')).toHaveCount(3);
    await expect(priorities.locator('.priority').filter({hasText:'Peer standing'})).toHaveCount(0);
    const standing=page.locator('[aria-controls="analysis-standing"]');
    await expect(standing).toContainText('Peer evidence only');
    await standing.click();
    await expect(page.locator('#analysis-standing')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Switch theme'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button',{name:'Toggle severe drawdown'}).click();
    await expect(priorities.locator('.attention-count[data-da-status="critical"]')).toContainText('0');
  });
}
test('a stock with missing company data has no gap count or empty detail section',async({page})=>{
  await page.goto('/__fixtures__/comparison-entry.html');
  await page.getByRole('combobox',{name:/Search Indian stocks/}).fill('HDFC');
  await page.getByRole('option',{name:/HDFCBANK/}).click();
  const priorities=page.getByRole('region',{name:'Analysis priorities'});
  await expect(priorities.locator('.attention-count')).toHaveCount(3);
  await expect(page.getByText(/Data gaps/i)).toHaveCount(0);
  await expect(priorities.locator('.priority').filter({hasText:'Financial health'})).toHaveCount(0);
  await expect(page.locator('[aria-controls="analysis-finance"]')).toHaveCount(0);
  await expect(page.getByRole('region',{name:'Stock verdict and next step summary'})).toContainText('HDFCBANK');
});
