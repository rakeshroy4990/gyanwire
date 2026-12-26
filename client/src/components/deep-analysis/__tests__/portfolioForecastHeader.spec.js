import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Deep Analysis portfolio forecast header', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeDeepAnalysis.vue', import.meta.url), 'utf8');

  it('shows the portfolio 1-year forecast in the header through a composable', () => {
    expect(page).toContain('usePortfolioForecast');
    expect(page).toContain('Portfolio 1Y forecast');
    expect(page).toContain('deep-analysis__forecast');
    expect(page).not.toContain('fetchHoldingBrief');
    expect(page).toContain('analystBrief');
    expect(page).toContain('analystBrief: analystBrief.value');
  });

  it('aligns the forecast card with the top of the page heading', () => {
    expect(page).toMatch(/\.deep-analysis__head\s*\{[^}]*align-items:\s*flex-start/);
    expect(page).not.toMatch(/\.deep-analysis__head\s*\{[^}]*align-items:\s*flex-end/);
  });
});
