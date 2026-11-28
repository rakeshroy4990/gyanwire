import { beforeEach, describe, expect, it } from 'vitest';
import { previousLocation, recordNavigation, resetPageTrail } from '../pageTrail.js';

beforeEach(() => {
  resetPageTrail();
});

describe('pageTrail', () => {
  it('remembers the page a person left, and pops it when they return', () => {
    recordNavigation(
      { name: 'action-plan', params: { id: 'plan-1' }, query: {} },
      { name: 'news-ideas', params: { id: 'story-1' }, query: { src: 'feed' } },
    );
    expect(previousLocation()).toEqual({
      name: 'news-ideas',
      params: { id: 'story-1' },
      query: { src: 'feed' },
    });

    recordNavigation(
      { name: 'news-ideas', params: { id: 'story-1' }, query: { src: 'feed' } },
      { name: 'action-plan', params: { id: 'plan-1' }, query: { step: 's1' } },
    );
    expect(previousLocation()).toBeNull();
  });

  it('ignores a step change on the same plan', () => {
    recordNavigation(
      { name: 'action-plan', params: { id: 'plan-1' }, query: {} },
      { name: 'research', params: {}, query: {} },
    );
    recordNavigation(
      { name: 'action-plan', params: { id: 'plan-1' }, query: { step: 's1b' } },
      { name: 'action-plan', params: { id: 'plan-1' }, query: {} },
    );
    expect(previousLocation()).toEqual({
      name: 'research',
      params: {},
      query: {},
    });
  });

  it('keeps a direct visit from becoming a previous page', () => {
    recordNavigation(
      { name: 'action-plan', params: { id: 'plan-1' }, query: {} },
      { name: undefined, params: {}, query: {} },
    );
    expect(previousLocation()).toBeNull();
  });

  it('walks back through the pages that were opened', () => {
    recordNavigation(
      { name: 'news-ideas', params: { id: 'story-1' }, query: {} },
      { name: 'research', params: {}, query: {} },
    );
    recordNavigation(
      { name: 'action-plan', params: { id: 'plan-1' }, query: {} },
      { name: 'news-ideas', params: { id: 'story-1' }, query: {} },
    );
    expect(previousLocation().name).toBe('news-ideas');

    recordNavigation(
      { name: 'news-ideas', params: { id: 'story-1' }, query: {} },
      { name: 'action-plan', params: { id: 'plan-1' }, query: {} },
    );
    expect(previousLocation().name).toBe('research');
  });
});
