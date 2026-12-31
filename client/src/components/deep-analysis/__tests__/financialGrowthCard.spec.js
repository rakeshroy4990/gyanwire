import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse, compileTemplate } from '@vue/compiler-sfc';

describe('financial growth view wiring', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');
  const card = readFileSync(new URL('../FinancialGrowthCard.vue', import.meta.url), 'utf8');

  it('exposes the same growth model in its own tab and existing growth scorecard', () => {
    expect(page).toContain("{ id: 'growth', label: 'Growth' }");
    expect(page).toContain(":financial-growth=\"financialGrowth\"");
    expect(page).toContain('buildFinancialGrowth({ stock: stock10Y.value, peers: peerStocks.value })');
    expect(plan).toContain('section.id === \'growth\'');
    expect(page).toContain("switchToPlan: activeTab.value !== 'growth'");
  });

  it('compiles the table and displays all horizons, missing data and peer coverage', () => {
    const { descriptor, errors } = parse(card);
    expect(errors).toEqual([]);
    expect(compileTemplate({ source: descriptor.template.content, filename: 'FinancialGrowthCard.vue', id: 'growth' }).errors).toEqual([]);
    for (const label of ['Recent YoY', '1Y FY', '3Y CAGR', '5Y CAGR', '1Y vs 3Y trend', 'Score / 10', 'Weighted data coverage', 'Comparable peer rank', 'No direct industry peers returned']) expect(card).toContain(label);
  });
});
