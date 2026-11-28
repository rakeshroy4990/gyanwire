import { describe, expect, it } from 'vitest';
import { leadBadge, metaItems, signalLabel, whyLine, worthIdea } from '../newsCard.js';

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
  });

  it('prefers the relevance reason for the why-line', () => {
    expect(whyLine({ relevanceReason: ' A ', whyIdea: 'B' })).toBe('A');
    expect(whyLine({ description: 'D' })).toBe('D');
    expect(whyLine(null)).toBe('');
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
