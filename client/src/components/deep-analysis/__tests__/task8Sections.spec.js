import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const planView = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');
const pageView = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
const sectorView = readFileSync(new URL('../SectorPerformanceTable.vue', import.meta.url), 'utf8');

describe('Task 8 checklist and portfolio sections', () => {
  it('renders only triggered checklist items', () => {
    expect(planView).toContain('plan.checklist');
    expect(planView).not.toContain('Four practical checks');
    expect(planView).not.toContain('Healthy size check');
  });

  it('keeps the sector table off the stock plan and on a portfolio tab', () => {
    expect(planView).not.toContain('How Different Indian Sectors Are Performing');
    expect(pageView).toMatch(/id: 'portfolio'/);
    expect(pageView).toContain('SectorPerformanceTable');
    expect(sectorView).toContain('How Different Indian Sectors Are Performing');
    expect(sectorView).toContain('sectorAverageText');
  });

  it('shows Holding period unknown on the taxes tab when there are no lots', () => {
    expect(pageView).toContain('Holding period unknown');
    expect(pageView).toContain('EQUITY_DELIVERY');
  });
});
