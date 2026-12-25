import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLoginContinue,
  feedPausedForLogin,
  hasLoginContinue,
  reloadMcpPageAfterLogin,
  resumeLoginContinue,
  setLoginContinue,
} from '../loginContinue.js';

beforeEach(() => {
  clearLoginContinue();
});

describe('loginContinue', () => {
  it('sends the signed-out click to that route after sign-in', async () => {
    const push = vi.fn().mockResolvedValue(undefined);
    const location = { name: 'news-ideas', params: { id: 'story-1' } };
    setLoginContinue(location);

    expect(hasLoginContinue()).toBe(true);
    expect(feedPausedForLogin()).toBe(true);

    await expect(resumeLoginContinue({ push })).resolves.toBe(true);
    expect(push).toHaveBeenCalledWith(location);
    expect(hasLoginContinue()).toBe(false);
    expect(feedPausedForLogin()).toBe(false);
  });

  it('keeps the feed paused until the click finishes', async () => {
    let release;
    const done = new Promise((resolve) => {
      release = resolve;
    });
    setLoginContinue(() => done);

    const pending = resumeLoginContinue();
    await Promise.resolve();
    expect(feedPausedForLogin()).toBe(true);

    release();
    await pending;
    expect(feedPausedForLogin()).toBe(false);
  });

  it('drops the click when sign-in is dismissed', async () => {
    const push = vi.fn();
    setLoginContinue({ name: 'pricing' });
    clearLoginContinue();

    await expect(resumeLoginContinue({ push })).resolves.toBe(false);
    expect(push).not.toHaveBeenCalled();
    expect(feedPausedForLogin()).toBe(false);
  });
});

describe('reloadMcpPageAfterLogin', () => {
  it('reloads the share-market page when sign-in happens there', () => {
    const location = { pathname: '/share-market/mcp', reload: vi.fn() };

    expect(reloadMcpPageAfterLogin(true, false, location)).toBe(true);
    expect(location.reload).toHaveBeenCalledOnce();
  });

  it('reloads a holdings page under the same section', () => {
    const location = { pathname: '/share-market/mcp/holdings', reload: vi.fn() };

    expect(reloadMcpPageAfterLogin(true, false, location)).toBe(true);
    expect(location.reload).toHaveBeenCalledOnce();
  });

  it('reloads the Kite page when sign-in happens there', () => {
    const location = { pathname: '/share-market/kite', reload: vi.fn() };

    expect(reloadMcpPageAfterLogin(true, false, location)).toBe(true);
    expect(location.reload).toHaveBeenCalledOnce();
  });

  it('reloads a Kite holdings page under the same section', () => {
    const location = { pathname: '/share-market/kite/holdings', reload: vi.fn() };

    expect(reloadMcpPageAfterLogin(true, false, location)).toBe(true);
    expect(location.reload).toHaveBeenCalledOnce();
  });

  it('leaves other pages alone', () => {
    const location = { pathname: '/news', reload: vi.fn() };

    expect(reloadMcpPageAfterLogin(true, false, location)).toBe(false);
    expect(location.reload).not.toHaveBeenCalled();
  });

  it('does not reload when the person was already signed in', () => {
    const location = { pathname: '/share-market/mcp', reload: vi.fn() };

    expect(reloadMcpPageAfterLogin(true, true, location)).toBe(false);
    expect(reloadMcpPageAfterLogin(false, true, location)).toBe(false);
    expect(location.reload).not.toHaveBeenCalled();
  });
});
