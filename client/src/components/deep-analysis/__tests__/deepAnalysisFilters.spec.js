import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis history and taste filters', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');

  it('removes the rupee-assumption and verdict-explanation sections', () => {
    expect(plan).not.toContain('These rupee amounts use your money');
    expect(plan).not.toContain('Why We Gave This Verdict (Every Number Explained Simply)');
    expect(plan).not.toContain('How much money is in your stock portfolio?');
    expect(plan).not.toContain('How much cash can you invest right now?');
    expect(plan).not.toContain('Change my amounts');
    expect(plan).not.toMatch(/stock budget|ready cash/i);
  });

  it('puts year and taste on a filter bar and verdict details behind an info button', () => {
    expect(plan).toContain('Judge this stock using');
    expect(plan).toContain('YEAR_OPTIONS = [20, 15, 10, 5, 3, 1]');
    expect(plan).toContain("option === 1 ? 'year' : 'years'");
    expect(plan).toContain('How much of one company feels safe?');
    expect(plan).toContain('Why this verdict');
    expect(plan).toContain('aria-label="Why this verdict"');
  });

  it('shows core rating subsections with a score on the Stock Plan', () => {
    expect(plan).toContain('Rating by core area');
    expect(plan).toContain('plan?.ratingSections');
    expect(plan).toContain('section.score');
    expect(plan).toContain('section.label');
    expect(plan).toContain('rating-section__score');
    expect(plan).toContain("openSections.rating ? 'Hide' : 'Show'");
    expect(plan).toContain('Area ratings could not be loaded');
    expect(plan).toContain('Reported figure · rating basis incomplete');
    expect(plan).not.toContain('Not scored — excluded from the overall rating');
    const ratingBlock = plan.slice(
      plan.indexOf('class="rating-sections"'),
      plan.indexOf('Price Zones Map'),
    );
    expect(ratingBlock).toContain('rating-section__score');
    expect(ratingBlock).not.toContain('score-num">{{ section.score }}');
  });

  it('sizes the plan from the connected portfolio and Kite cash, without editable money fields', () => {
    expect(page).toContain('equityCash');
    expect(page).not.toContain('customBudgetInr');
    expect(page).not.toContain('customCashInr');
    expect(page).toContain('cashAvailableInr: equityCash.value');
  });

  it('does not reload recommendations from a Stock Plan taste tap', () => {
    const tasteHandler = page.slice(page.indexOf('async function onRiskStyleChange'), page.indexOf('async function applyScreenerPreset'));
    expect(tasteHandler).toContain('riskStyle.value = nextStyle');
    expect(tasteHandler).not.toContain('loadGyanwireRecommendations');
    expect(tasteHandler).toContain('recommendationsResult.value = null');
  });

  it('does not claim a connected portfolio when none is connected', () => {
    expect(plan).toContain('portfolioConnected');
    expect(plan).toContain('Rupee ranges follow your connected portfolio and the taste you picked above.');
    expect(plan).toContain('Rupee ranges follow the taste you picked above.');
  });
});
