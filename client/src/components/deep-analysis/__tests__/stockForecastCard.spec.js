import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis stock forecast card', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');
  const plan = readFileSync(new URL('../StockActionPlan.vue', import.meta.url), 'utf8');

  it('builds the forecast on the page and renders it from Stock Plan without fetching', () => {
    expect(page).toContain('stockForecastView');
    expect(page).toContain('useHoldingBrief');
    expect(page).not.toContain('fetchHoldingBrief');
    expect(plan).toContain('StockForecastCard');
    expect(plan).toContain('stockForecast');
    expect(plan.indexOf('<StockForecastCard')).toBeLessThan(plan.indexOf('<AnalystTargetsCard'));
  });

  it('shows analyst comparison, loading and unavailable states', () => {
    const card = readFileSync(new URL('../StockForecastCard.vue', import.meta.url), 'utf8');
    expect(card).toContain('1-year forecast for');
    expect(card).toContain('asOf');
    expect(card).not.toContain('If selling continues');
    expect(card).toContain('Reading the 1-year forecast');
    expect(card).toContain('analyst targets were not published');
    expect(card).toContain('Informational only. Not investment advice.');
    expect(card).toContain('stock-forecast__row');
    expect(card).toContain('Past-year price performance');
    expect(card).toContain('stockForecastHeadline');
    expect(card).toContain('<summary>Forecast details</summary>');
    expect(card).not.toContain('<details open');
    expect(card).toContain('1-year volatility stress illustration');
    expect(card).toContain("aggregate target's publication date is not confirmed");
    expect(page).toContain('historicalOutlook');
    expect(page).toContain('price: forecastQuote.value?.price ?? null');
    expect(card).not.toContain('section-toggle-btn');
    expect(card).not.toContain('>Hide<');
    expect(card).not.toContain('Published analyst 1-year targets, adjusted slightly');
    expect(card).not.toContain('fetchHoldingBrief');
    expect(card).not.toContain('valuesHidden');
  });
});
