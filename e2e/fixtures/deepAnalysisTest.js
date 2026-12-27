import { expect, test as base } from '@playwright/test';
import { baselineAsOf, isolateDeepAnalysisApi } from './deepAnalysisBaseline.js';

export { expect };
export const test = base.extend({
  serviceWorkers: 'block',
  isolatedApi: [async ({ context, page }, use) => {
    const unexpected = await isolateDeepAnalysisApi(context);
    await page.clock.setFixedTime(new Date(baselineAsOf));
    await use();
    expect(unexpected, 'Every API call must be handled by a fixture').toEqual([]);
  }, { auto: true }],
});
