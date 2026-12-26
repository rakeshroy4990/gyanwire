import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useAuthSessionStore } from '../authSession.store.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

describe('authSession hasPassword', () => {
  beforeEach(() => {
    globalThis.sessionStorage = memoryStorage();
    setActivePinia(createPinia());
  });

  it('starts unknown and records a Google account with no password', () => {
    const session = useAuthSessionStore();
    expect(session.hasPassword).toBeNull();

    session.applyProfile(
      { userId: 'u1', email: 'g@example.com', hasPassword: false },
      { authMethod: 'google' },
    );

    expect(session.hasPassword).toBe(false);
    expect(session.authMethod).toBe('google');
    expect(session.isAuthenticated).toBe(true);
  });

  it('persists hasPassword so a reload still hides the set-password form', () => {
    const session = useAuthSessionStore();
    session.applyProfile(
      { userId: 'u1', email: 'g@example.com', hasPassword: false },
      { authMethod: 'google' },
    );
    session.applyProfile(
      { userId: 'u1', email: 'g@example.com', hasPassword: true },
      { authMethod: 'google', persist: true },
    );

    setActivePinia(createPinia());
    const restored = useAuthSessionStore();
    expect(restored.hydrateFromStorage()).toBe(true);
    expect(restored.hasPassword).toBe(true);
    expect(restored.email).toBe('g@example.com');
    expect(restored.userId).toBe('u1');
  });

  it('reads PascalCase HasPassword from older payloads', () => {
    const session = useAuthSessionStore();
    session.applyProfile({ userId: 'u1', email: 'g@example.com', HasPassword: true });
    expect(session.hasPassword).toBe(true);
  });
});
