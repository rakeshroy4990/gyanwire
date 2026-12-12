import { describe, expect, it } from 'vitest';
import { isTemplateWhy, leadBadge, metaItems, signalLabel, whyLine, worthIdea } from '../newsCard.js';
import { clearRejectedStories, rememberRejectedStory } from '../rejectedStories.js';

describe('newsCard helpers', () => {
  it('labels signals and treats unknown as empty', () => {
    expect(signalLabel('pricing')).toBe('Price');
    expect(signalLabel('LAUNCH')).toBe('Launch');
    expect(signalLabel('nope')).toBe('');
  });

  it('respects the server worthIdea flag before falling back to the signal', () => {
    expect(worthIdea({ worthIdea: false, signalType: 'launch' })).toBe(false);
    expect(worthIdea({ signalType: 'funding' })).toBe(true);
    expect(worthIdea({ signalType: 'opinion' })).toBe(false);
    expect(worthIdea({ worthIdea: true, weakSignal: true, signalType: 'launch' })).toBe(false);

    clearRejectedStories();
    rememberRejectedStory('https://example.com/no-buyer', 'No clear buyer');
    expect(worthIdea({ worthIdea: true, signalType: 'launch', url: 'https://example.com/no-buyer/' })).toBe(false);
    clearRejectedStories();
  });

  it('shows a real buyer sentence and hides template lines', () => {
    expect(whyLine({ why: 'Lab owners in Delhi must file logs before 1 November.' })).toBe(
      'Lab owners in Delhi must file logs before 1 November.',
    );
    expect(whyLine({ why: 'Early users of Anthropic could pay for a setup checklist.' })).toBe('');
    expect(whyLine({ whyIdea: 'Compliance leads could pay for a one-page brief on what this rule changes.' })).toBe('');
    expect(whyLine({ description: 'Raw article text' })).toBe('');
    expect(whyLine(null)).toBe('');
    expect(isTemplateWhy('Builders could use this project as the base for a product.')).toBe(true);
  });

  it('keeps one badge, strongest first', () => {
    expect(leadBadge({ badges: ['business_ready', 'must_know'] })).toEqual({ key: 'must_know', label: 'Must know' });
    expect(leadBadge({ badges: [] })).toBeNull();
  });

  it('builds one meta line with age, source, coverage and flags', () => {
    const items = metaItems({ ageLabel: '2 days ago', host: 'inc42.com', coverageCount: 3, countryName: 'India', sample: true });
    expect(items.map((i) => i.text)).toEqual(['2 days ago', 'inc42.com', '3 sources', 'India', 'Sample data']);
    expect(metaItems({ host: 'x.com', countryName: 'India' }, { showCountry: false }).map((i) => i.text)).toEqual(['x.com']);
  });
});
