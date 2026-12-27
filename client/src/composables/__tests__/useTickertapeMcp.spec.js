import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, name: 'tickertape-mcp' }),
}));

vi.mock('../useAuth.js', () => ({
  useAuth: () => ({ isAuthenticated: { value: true }, userId: { value: 'fixture-user' } }),
}));

vi.mock('../../services/auth.service.js', () => ({
  openLoginPopup: vi.fn(),
}));

vi.mock('../../services/tickertape.service.js', () => ({
  fetchTickertapeStatus: vi.fn(),
  fetchTickertapeSaved: vi.fn(),
  connectTickertape: vi.fn(),
  disconnectTickertape: vi.fn(),
}));

import { fetchTickertapeSaved, fetchTickertapeStatus } from '../../services/tickertape.service.js';
import { useTickertapeMcp } from '../useTickertapeMcp.js';

const SAVED = {
  saved: true,
  savedAt: '2026-12-25T06:32:00Z',
  results: [{ name: 'get_holdings', ok: true, data: [{ symbol: 'INFY', quantity: 10 }] }],
};

describe('useTickertapeMcp first load', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts loading and not ready so pages do not offer Connect early', () => {
    const tape = useTickertapeMcp();
    expect(tape.loading.value).toBe(true);
    expect(tape.ready.value).toBe(false);
  });

  it('keeps the newer load when an older one answers last', async () => {
    let answerOld;
    fetchTickertapeStatus
      .mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve; }))
      .mockResolvedValueOnce({ connected: true });
    fetchTickertapeSaved.mockResolvedValue(SAVED);

    const tape = useTickertapeMcp();
    const older = tape.load();
    await tape.load();
    answerOld({ connected: false });
    await older;

    expect(tape.connected.value).toBe(true);
    expect(tape.results.value).toHaveLength(1);
    expect(tape.loading.value).toBe(false);
    expect(tape.ready.value).toBe(true);
  });

  it('drops the saved holdings once the status says not connected, such as after sign-out', async () => {
    fetchTickertapeStatus.mockResolvedValueOnce({ connected: true });
    fetchTickertapeSaved.mockResolvedValue(SAVED);
    const tape = useTickertapeMcp();
    await tape.load();
    expect(tape.results.value).toHaveLength(1);

    fetchTickertapeStatus.mockResolvedValueOnce({ connected: false });
    await tape.load();

    expect(tape.connected.value).toBe(false);
    expect(tape.results.value).toEqual([]);
    expect(tape.ready.value).toBe(true);
  });
});
