import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, name: 'kite-mcp' }),
}));

vi.mock('../useAuth.js', () => ({
  useAuth: () => ({ isAuthenticated: { value: true }, userId: { value: 'fixture-user' } }),
}));

vi.mock('../../services/auth.service.js', () => ({
  openLoginPopup: vi.fn(),
}));

vi.mock('../../services/kite.service.js', () => ({
  fetchKiteStatus: vi.fn(),
  fetchKiteSaved: vi.fn(),
  connectKite: vi.fn(),
  disconnectKite: vi.fn(),
}));

import { fetchKiteSaved, fetchKiteStatus } from '../../services/kite.service.js';
import { useKiteMcp } from '../useKiteMcp.js';

describe('useKiteMcp first load', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the first paint in the loading state until Kite has been checked', async () => {
    const kite = useKiteMcp();
    expect(kite.loading.value).toBe(true);
    expect(kite.ready.value).toBe(false);
    expect(kite.connected.value).toBe(false);
  });

  it('marks Kite ready and connected after the saved holdings arrive', async () => {
    fetchKiteStatus.mockResolvedValue({ connected: true, server: 'https://mcp.kite.trade/mcp' });
    fetchKiteSaved.mockResolvedValue({
      saved: true,
      savedAt: '2026-12-25T06:32:00Z',
      results: [{
        name: 'get_holdings',
        ok: true,
        data: [{ tradingsymbol: 'INFY', quantity: 10, last_price: 1600, average_price: 1500 }],
      }],
    });

    const kite = useKiteMcp();
    await kite.load();

    expect(kite.connected.value).toBe(true);
    expect(kite.saved.value).toBe(true);
    expect(kite.model.value.holdings).toHaveLength(1);
    expect(kite.loading.value).toBe(false);
    expect(kite.ready.value).toBe(true);
  });

  it('ends ready and not connected for a person who has not connected Kite', async () => {
    fetchKiteStatus.mockResolvedValue({ connected: false });

    const kite = useKiteMcp();
    await kite.load();

    expect(kite.ready.value).toBe(true);
    expect(kite.loading.value).toBe(false);
    expect(kite.connected.value).toBe(false);
    expect(fetchKiteSaved).not.toHaveBeenCalled();
  });

  it('ends the loading state when the status check fails', async () => {
    fetchKiteStatus.mockRejectedValue(new Error('Failed to fetch'));

    const kite = useKiteMcp();
    await kite.load();

    expect(kite.ready.value).toBe(true);
    expect(kite.loading.value).toBe(false);
    expect(kite.error.value).toBe('Could not check whether Kite is connected.');
  });

  it('keeps the newer load when an older one answers last', async () => {
    let answerOld;
    fetchKiteStatus
      .mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve; }))
      .mockResolvedValueOnce({ connected: true });
    fetchKiteSaved.mockResolvedValue({
      saved: true,
      results: [{
        name: 'get_holdings',
        ok: true,
        data: [{ tradingsymbol: 'TCS', quantity: 2, last_price: 4000, average_price: 3500 }],
      }],
    });

    const kite = useKiteMcp();
    const older = kite.load();
    await kite.load();
    expect(kite.connected.value).toBe(true);
    expect(kite.loading.value).toBe(false);

    answerOld({ connected: false });
    await older;

    expect(kite.connected.value).toBe(true);
    expect(kite.model.value.holdings).toHaveLength(1);
    expect(kite.ready.value).toBe(true);
  });

  it('stays loading while a newer load is still running', async () => {
    let answerNew;
    fetchKiteStatus
      .mockResolvedValueOnce({ connected: false })
      .mockImplementationOnce(() => new Promise((resolve) => { answerNew = resolve; }));

    const kite = useKiteMcp();
    const older = kite.load();
    const newer = kite.load();
    await older;
    expect(kite.loading.value).toBe(true);

    answerNew({ connected: false });
    await newer;
    expect(kite.loading.value).toBe(false);
  });
});
