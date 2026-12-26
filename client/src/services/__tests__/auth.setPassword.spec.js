import { beforeEach, describe, expect, it, vi } from 'vitest';

const applyProfile = vi.fn();
const sessionState = {
  userId: 'u1',
  email: 'g@example.com',
  authMethod: 'google',
  hasPassword: false,
  applyProfile,
};

vi.mock('../../stores/authSession.store.js', () => ({
  useAuthSessionStore: () => sessionState,
}));

vi.mock('../../stores/authForm.store.js', () => ({
  useAuthFormStore: () => ({}),
}));

vi.mock('../../stores/ui.store.js', () => ({
  useUiStore: () => ({}),
}));

vi.mock('../../stores/profile.store.js', () => ({
  useProfileStore: () => ({ setProfile: vi.fn() }),
}));

vi.mock('../apiBase.js', () => ({
  apiUrl: (path) => `http://api.test${path}`,
}));

describe('setAccountPassword', () => {
  beforeEach(() => {
    vi.resetModules();
    applyProfile.mockReset();
    sessionState.hasPassword = false;
    sessionState.authMethod = 'google';
    globalThis.fetch = vi.fn();
  });

  it('posts the new password and marks the session as having one', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { userId: 'u1', email: 'g@example.com', hasPassword: true },
      }),
    });

    const { setAccountPassword } = await import('../auth.service.js');
    await expect(setAccountPassword({ password: 'Secret123', confirmPassword: 'Secret123' }))
      .resolves.toEqual({ userId: 'u1', email: 'g@example.com', hasPassword: true });

    expect(fetch).toHaveBeenCalledWith(
      'http://api.test/api/auth/password',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ password: 'Secret123', confirmPassword: 'Secret123' }),
      }),
    );
    expect(fetch.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json' });
    expect(applyProfile).toHaveBeenCalledWith(
      { userId: 'u1', email: 'g@example.com', hasPassword: true },
      expect.objectContaining({
        identityFallback: 'g@example.com',
        authMethod: 'google',
        persist: true,
      }),
    );
  });

  it('surfaces the API error message', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      json: async () => ({
        success: false,
        message: 'Password must include at least one letter and one number.',
        errorCode: 'AUTH_PASSWORD_POLICY',
      }),
    });

    const { setAccountPassword } = await import('../auth.service.js');
    await expect(setAccountPassword({ password: 'password', confirmPassword: 'password' }))
      .rejects.toThrow('Password must include at least one letter and one number.');
    expect(applyProfile).not.toHaveBeenCalled();
  });

  it('uses a fallback error when the API body is empty', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      json: async () => null,
    });

    const { setAccountPassword } = await import('../auth.service.js');
    await expect(setAccountPassword({ password: 'Secret123', confirmPassword: 'Secret123' }))
      .rejects.toThrow('Could not save the password.');
    expect(applyProfile).not.toHaveBeenCalled();
  });

  it('does not mark a password when the session is unauthenticated', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      json: async () => ({
        success: false,
        message: 'Not authenticated.',
        errorCode: 'AUTH_UNAUTHORIZED',
      }),
    });

    const { setAccountPassword } = await import('../auth.service.js');
    await expect(setAccountPassword({ password: 'Secret123', confirmPassword: 'Secret123' }))
      .rejects.toThrow('Not authenticated.');
    expect(applyProfile).not.toHaveBeenCalled();
  });

  it('does not treat a success:false 200 as saved', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: false,
        message: 'This account already has a password.',
        errorCode: 'AUTH_PASSWORD_ALREADY_SET',
      }),
    });

    const { setAccountPassword } = await import('../auth.service.js');
    await expect(setAccountPassword({ password: 'Secret123', confirmPassword: 'Secret123' }))
      .rejects.toThrow('This account already has a password.');
    expect(applyProfile).not.toHaveBeenCalled();
  });
});
