import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLoginContinue,
  feedPausedForLogin,
  hasLoginContinue,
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
