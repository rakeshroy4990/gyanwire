import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/tickertape.service.js', () => ({
  fetchHoldingBrief: vi.fn(),
}));

import { fetchHoldingBrief } from '../../services/tickertape.service.js';
import { useHoldingBrief } from '../useHoldingBrief.js';

describe('useHoldingBrief', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('drops a stale brief after the selected symbol changes', async () => {
    let resolveReliance;
    fetchHoldingBrief
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveReliance = resolve;
      }))
      .mockResolvedValueOnce({
        holdings: [{ symbol: 'INFY', target: '1800', low: '1400', median: '1750' }],
      });

    const briefState = useHoldingBrief();
    const first = briefState.load('RELIANCE');
    const second = briefState.load('INFY');
    resolveReliance({
      holdings: [{ symbol: 'RELIANCE', target: '966', low: '830', median: '950' }],
    });
    await first;
    await second;

    expect(briefState.brief.value?.symbol).toBe('INFY');
    expect(briefState.brief.value?.target).toBe('1800');
    expect(briefState.loading.value).toBe(false);
  });

  it('does not keep a brief row for a different symbol', async () => {
    fetchHoldingBrief.mockResolvedValueOnce({
      holdings: [{ symbol: 'RELIANCE', target: '966', low: '830', median: '950' }],
    });

    const briefState = useHoldingBrief();
    await briefState.load('INFY');

    expect(briefState.brief.value).toBeNull();
  });
});
