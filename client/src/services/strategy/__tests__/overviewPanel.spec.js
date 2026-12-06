import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('largest holdings panel', () => {
  const page = readFileSync(new URL('../../../pages/tickertape/TickertapeOverview.vue', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../../../components/holdings/LargestHoldings.vue', import.meta.url), 'utf8');

  it('does not fetch from the page or tell the reader to start buying', () => {
    expect(page).not.toContain('fetchHoldingBrief');
    expect(page).not.toContain('Start buying');
    expect(page).not.toContain('Name not sent');
    expect(panel).toContain('Informational only. Not investment advice.');
    expect(panel).toContain('v-if="activeRow"');
    expect(panel).not.toContain('v-for="row in rows"');
  });
});
