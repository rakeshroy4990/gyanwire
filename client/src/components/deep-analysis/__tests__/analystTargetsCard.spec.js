import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis analyst targets card', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');
  const card = readFileSync(new URL('../AnalystTargetsCard.vue', import.meta.url), 'utf8');

  it('loads the brief through the holding-brief composable and does not fetch from the page', () => {
    expect(page).toContain('useHoldingBrief');
    expect(page).toContain('analystTargetView');
    expect(page).toContain('planSharePrice');
    expect(page).not.toContain('fetchHoldingBrief');
    expect(plan).toContain('AnalystTargetsCard');
    expect(plan).toContain('analystTargets');
  });

  it('renders the heading, rank, ranges, and unavailable copy', () => {
    expect(card).toContain('Analyst targets for');
    expect(card).toContain('Buying range');
    expect(card).toContain('Hold range');
    expect(card).toContain('Selling range');
    expect(card).toContain('Analyst targets were not published');
    expect(card).toContain('Informational only. Not investment advice.');
    expect(card).not.toContain('fetchHoldingBrief');
  });

  it('does not fetch, mask share prices, or show a leftover plan card after a symbol switch', () => {
    expect(card).not.toContain('fetchHoldingBrief');
    expect(card).not.toContain('valuesHidden');
    expect(card).toContain("raw === '1' ? '1 analyst'");
    expect(card).toContain('v-if="view.selling"');
    expect(card).toContain('v-if="view.holding"');
    expect(plan).toContain('analystTargets.symbol === plan.symbol');
    expect(page).toContain('planMatchesSelection');
    expect(page).toContain('v-if="!isAuthenticated"');
    expect(page).not.toContain('priceZones');
  });

  it('uses the same Deep Analysis page for Kite and Tickertape', () => {
    const router = readFileSync(new URL('../../../router/index.js', import.meta.url), 'utf8');
    expect(router).toContain("name: 'kite-deep-analysis', component: TickertapeDeepAnalysis");
    expect(router).toContain("name: 'tickertape-deep-analysis', component: TickertapeDeepAnalysis");
  });

  it('opens every plan section by default and lets the heading collapse it', () => {
    const guide = readFileSync(new URL('../DeepAnalysisGuide.vue', import.meta.url), 'utf8');
    expect(plan).toContain('hero: true');
    expect(plan).toContain('planner: false');
    expect(plan).toContain('zones: true');
    expect(plan).toContain('steps: true');
    expect(plan).toContain('verdict: true');
    expect(plan).toContain('guardrails: true');
    expect(plan).toContain('sectors: true');
    expect(plan).toContain("toggleSection('hero')");
    expect(plan).toMatch(/hero-card__headline[\s\S]*toggleSection\('hero'\)|toggleSection\('hero'\)[\s\S]*hero-card__headline/);
    expect(card).toContain('section-head__trigger');
    expect(card).toContain('@click="open = !open"');
    expect(page).toContain('const showGuide = ref(true)');
    expect(guide).toContain('guide-box__title');
    expect(guide).toMatch(/guide-box__title[\s\S]*@click="emit\('toggle'\)"|@click="emit\('toggle'\)"[\s\S]*guide-box__title/);
    expect(guide).toContain('guide-box__trigger');
  });
});
