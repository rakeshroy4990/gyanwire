import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis portfolio forecast header', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');

  it('shows the portfolio 1-year forecast on the Portfolio tab through a composable', () => {
    expect(page).toContain('usePortfolioForecast');
    expect(page).toContain('Portfolio 1Y forecast');
    expect(page.indexOf('aria-label="Portfolio 1Y forecast"')).toBeGreaterThan(page.indexOf("activeTab === 'portfolio'"));
    expect(page).not.toContain('fetchHoldingBrief');
    expect(page).toContain('analystBrief');
    expect(page).toContain('planFor(stock10Y.value, selectedInstrument.value, peerStocks.value, analystBrief.value)');
    expect(page).toContain('analystBrief: available.issuer ? brief : null');
  });

  it('aligns the forecast card with the top of the page heading', () => {
    expect(page).toMatch(/\.deep-analysis__head\s*\{[^}]*align-items:\s*flex-start/);
    expect(page).not.toMatch(/\.deep-analysis__head\s*\{[^}]*align-items:\s*flex-end/);
  });
});
