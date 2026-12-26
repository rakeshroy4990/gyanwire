import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Task 4 score visibility', () => {
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');

  it('shows business-type weights and coverage on the rating card', () => {
    expect(plan).toContain('plan.scoreWeights');
    expect(plan).toContain('coverageLabel');
    expect(plan).toContain('Not enough data');
    expect(plan).toContain('scoreLabel');
    expect(plan).not.toContain('function sectionBand');
  });

  it('does not print a headline score when the plan has none', () => {
    expect(plan).toContain('overallRating?.score == null');
    expect(plan).toContain('Not enough data');
    expect(plan).toMatch(/plan\.verdict\.score == null[\s\S]*Not enough data/);
    expect(plan).not.toMatch(/plan\.verdict\.score \}\/100/);
  });

  it('passes same-type peers into the plan when the page has them', () => {
    expect(page).toContain('peers:');
  });
});
