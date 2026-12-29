import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis sell-below-average toggle', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');

  it('keeps the toggle in page memory and passes it into the plan builder', () => {
    expect(page).toContain('allowSellBelowAverage');
    expect(page).toContain('allowSellBelowAverage: allowSellBelowAverage.value');
    expect(page).toMatch(/watch\(\s*selectedInstrument/);
    expect(plan).toContain('I am willing to sell below my average');
    expect(plan).toContain('Off means sell steps wait until the price is back at your average buy price.');
    expect(plan).toContain('waitForAverageAvailable');
    expect(plan).toContain('update:allowSellBelowAverage');
    expect(plan).not.toContain('buildDeepAnalysisPlan');
  });
});
