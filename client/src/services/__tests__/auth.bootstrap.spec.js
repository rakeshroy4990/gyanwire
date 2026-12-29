import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthSessionStore } from '../../stores/authSession.store.js';
import { useProfileStore } from '../../stores/profile.store.js';
import { bootstrapAuthSession } from '../auth.service.js';

vi.mock('../apiBase.js', () => ({ apiUrl: path => 'http://api.test' + path }));

const validUser = { userId: 'test-user', email: 'person@example.invalid' };
const response = (status, payload) => ({ status, ok: status >= 200 && status < 300, json: async () => payload });
const unauthorized = () => response(401, { success: false, errorCode: 'AUTH_UNAUTHORIZED' });
const invalidRefresh = () => response(401, { success: false, errorCode: 'AUTH_REFRESH_INVALID' });
const valid = () => response(200, { success: true, data: validUser });

describe('startup session restoration', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => vi.unstubAllGlobals());

  it('does not probe the server for an already signed-out visitor', async () => {
    expect(await bootstrapAuthSession()).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('restores a valid cookie-backed profile without refreshing', async () => {
    const session = useAuthSessionStore();
    session.applyProfile(validUser, { authMethod: 'google' });
    fetch.mockResolvedValueOnce(valid());
    expect(await bootstrapAuthSession()).toBe(true);
    expect(session.isAuthenticated).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('http://api.test/api/auth/me', { method: 'GET', credentials: 'include' });
  });

  it('refreshes after a 401 and checks the replacement access cookie', async () => {
    const session = useAuthSessionStore();
    session.applyProfile(validUser, { authMethod: 'google' });
    fetch.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(valid()).mockResolvedValueOnce(valid());
    expect(await bootstrapAuthSession()).toBe(true);
    expect(session.isAuthenticated).toBe(true);
    expect(session.authMethod).toBe('google');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://api.test/api/auth/me', 'http://api.test/api/auth/refresh', 'http://api.test/api/auth/me',
    ]);
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'POST', credentials: 'include' });
  });

  it('clears a stale cached profile if both session cookies are missing or invalid', async () => {
    const session = useAuthSessionStore();
    const profile = useProfileStore();
    session.applyProfile(validUser);
    profile.setProfile({ displayName: 'Old profile' });
    fetch.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(invalidRefresh());
    expect(await bootstrapAuthSession()).toBe(false);
    expect(session.isAuthenticated).toBe(false);
    expect(profile.profile).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('remains signed out when refresh succeeds but the replacement cookie is unavailable', async () => {
    const session = useAuthSessionStore();
    session.applyProfile(validUser);
    fetch.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(valid()).mockResolvedValueOnce(unauthorized());
    expect(await bootstrapAuthSession()).toBe(false);
    expect(session.isAuthenticated).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
