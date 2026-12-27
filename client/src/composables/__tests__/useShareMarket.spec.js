import { beforeEach, describe, expect, it, vi } from 'vitest';

const route = { name: 'kite-mcp', query: {}, params: {} };

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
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

vi.mock('../../services/tickertape.service.js', () => ({
  fetchTickertapeStatus: vi.fn(),
  fetchTickertapeSaved: vi.fn(),
  connectTickertape: vi.fn(),
  disconnectTickertape: vi.fn(),
}));

import { fetchKiteSaved, fetchKiteStatus } from '../../services/kite.service.js';
import { useShareMarket } from '../useShareMarket.js';

describe('useShareMarket', () => {
  beforeEach(() => {
    route.name = 'kite-mcp';
    vi.clearAllMocks();
  });

  it('lets the shell and the overview read the same Kite connection after load', async () => {
    fetchKiteStatus.mockResolvedValue({ connected: true });
    fetchKiteSaved.mockResolvedValue({
      saved: true,
      results: [{
        name: 'get_holdings',
        ok: true,
        data: [{ tradingsymbol: 'INFY', quantity: 4, last_price: 1600, average_price: 1500 }],
      }],
    });

    const shell = useShareMarket();
    const overview = useShareMarket();
    await shell.load();

    expect(shell.connected.value).toBe(true);
    expect(overview.connected.value).toBe(true);
    expect(overview.ready.value).toBe(true);
    expect(overview.model.value.holdings).toHaveLength(1);
  });
});
