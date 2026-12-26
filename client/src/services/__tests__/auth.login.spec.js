import { beforeEach, describe, expect, it, vi } from 'vitest';

const applyProfile = vi.fn();
const resetLoginForm = vi.fn();
const closePopup = vi.fn();
const authFormState = {
  identity: 'g@example.com',
  password: 'Secret123',
  emailError: '',
  authError: '',
  isSubmitting: false,
  resetLoginForm,
};

vi.mock('../../stores/authSession.store.js', () => ({
  useAuthSessionStore: () => ({ applyProfile, email: 'g@example.com', authMethod: 'google' }),
}));

vi.mock('../../stores/authForm.store.js', () => ({
  useAuthFormStore: () => authFormState,
}));

vi.mock('../../stores/ui.store.js', () => ({
  useUiStore: () => ({ closePopup }),
}));

vi.mock('../../stores/profile.store.js', () => ({
  useProfileStore: () => ({ setProfile: vi.fn() }),
}));

vi.mock('../apiBase.js', () => ({
  apiUrl: (path) => `http://api.test${path}`,
}));

describe('loginWithPassword after a Google account sets a password', () => {
  beforeEach(() => {
    vi.resetModules();
    applyProfile.mockReset();
    resetLoginForm.mockReset();
    closePopup.mockReset();
    authFormState.identity = 'g@example.com';
    authFormState.password = 'Secret123';
    authFormState.emailError = '';
    authFormState.authError = '';
    authFormState.isSubmitting = false;
    globalThis.fetch = vi.fn();
  });

  it('signs in with email and password and stores hasPassword', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { userId: 'u1', email: 'g@example.com', hasPassword: true },
      }),
    });

    const { loginWithPassword } = await import('../auth.service.js');
    await expect(loginWithPassword()).resolves.toBe(true);

    expect(fetch).toHaveBeenCalledWith(
      'http://api.test/api/auth/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ EmailId: 'g@example.com', Password: 'Secret123' }),
      }),
    );
    expect(applyProfile).toHaveBeenCalledWith(
      { userId: 'u1', email: 'g@example.com', hasPassword: true },
      expect.objectContaining({ authMethod: 'password', persist: true }),
    );
    expect(closePopup).toHaveBeenCalled();
  });

  it('shows invalid credentials when the Google account still has no password', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      json: async () => ({
        success: false,
        message: 'Invalid email or password',
        errorCode: 'AUTH_INVALID_CREDENTIALS',
      }),
    });

    const { loginWithPassword } = await import('../auth.service.js');
    await expect(loginWithPassword()).resolves.toBe(false);
    expect(authFormState.authError).toBe('Invalid email or password');
    expect(applyProfile).not.toHaveBeenCalled();
  });
});
