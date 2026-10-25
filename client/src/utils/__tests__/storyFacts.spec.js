import { describe, expect, it } from 'vitest';
import { sourceHost, storyFacts } from '../storyFacts.js';

describe('storyFacts', () => {
  it('keeps the buyer line and two summary sentences', () => {
    const facts = storyFacts({
      whyIdea: 'Operators near this launch could pay for a short watchlist.',
      description: 'Blacksmith raised sixty six million. The round closed this week. A fourth sentence stays out.',
    });
    expect(facts).toHaveLength(3);
    expect(facts[0]).toContain('watchlist');
    expect(facts[2]).toContain('this week');
  });

  it('does not repeat the same line', () => {
    const line = 'Someone adopting this tool could pay for a setup checklist.';
    expect(storyFacts({ whyIdea: line, description: line })).toEqual([line]);
  });

  it('names the source host when the feed has no source label', () => {
    expect(sourceHost('https://www.techcrunch.com/story', '')).toBe('techcrunch.com');
    expect(sourceHost('https://example.com/a', 'TechCrunch')).toBe('TechCrunch');
  });
});
