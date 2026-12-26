import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Stock Plan hero header actions', () => {
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');
  const heroTop = plan.slice(
    plan.indexOf('class="hero-card__top"'),
    plan.indexOf('class="section-body"'),
  );

  it('keeps the verdict info button out of the pill row', () => {
    const pillRow = heroTop.slice(
      heroTop.indexOf('pill-row'),
      heroTop.indexOf('hero-card__actions'),
    );
    expect(pillRow).toContain('status-pill--action');
    expect(pillRow).not.toContain('verdict-info');
    expect(pillRow).not.toContain('Why this verdict');
  });

  it('keeps Hide out of the stock metadata line', () => {
    const meta = heroTop.slice(
      heroTop.indexOf('hero-card__meta'),
      heroTop.indexOf('hero-card__headline'),
    );
    expect(meta).toContain('plan.dataSourceLabel');
    expect(meta).not.toContain('section-toggle-btn');
    expect(meta).not.toContain("toggleSection('hero')");
  });

  it('places Why this verdict and Hide together at the end of the hero header', () => {
    const actionsStart = heroTop.indexOf('hero-card__actions');
    expect(actionsStart).toBeGreaterThan(heroTop.indexOf('pill-row'));
    expect(actionsStart).toBeLessThan(heroTop.indexOf('hero-card__meta'));
    const actions = heroTop.slice(actionsStart, heroTop.indexOf('hero-card__meta'));
    expect(actions).toContain('Why this verdict');
    expect(actions).toContain('verdict-info');
    expect(actions).toContain("toggleSection('hero')");
    expect(actions).toContain("openSections.hero ? 'Hide' : 'Show'");
  });

  it('keeps Why this verdict and Hide on the first header row from tablet width up', () => {
    expect(plan).toMatch(/@media \(min-width: 430px\) \{[\s\S]*\.hero-card__bar \{[\s\S]*flex-wrap: nowrap;/);
    expect(plan).toMatch(/@media \(min-width: 430px\) \{[\s\S]*\.pill-row \{[\s\S]*flex: 1 1 auto;/);
  });
});
