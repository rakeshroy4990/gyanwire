import { describe, expect, it } from 'vitest';
import { analystResearchView } from '../deepAnalysisAnalystResearch.js';

const asOf = '2026-12-28';
const report = { name: 'Broker A', target: '1,250', date: '2026-11-15', stance: 'Buy', url: 'https://example.com/report' };
const view = (symbol, name, overrides = {}) => analystResearchView({
  symbol, companyName: name, asOf,
  brief: { symbol, name, researchIdentityVerified: true, notes: [report], ...overrides }
});

describe('independent analyst research', () => {
  it.each([['HAL', 'Hindustan Aeronautics'], ['CAMS', 'Computer Age Management Services'], ['THERMAX', 'Thermax']])(
    'shows verified individual coverage for %s even without consensus', (symbol, name) => {
      const result = view(symbol, name);
      expect(result.reports).toHaveLength(1);
      expect(result.reports[0]).toMatchObject({ broker: 'Broker A', date: '2026-11-15', stale: false });
    });
  it('keeps latest report per house, flags old targets, and rejects invalid dates and values', () => {
    const result = view('TEST', 'Test Industries', {
      notes: [report, {...report, target: '900', date: '2026-09-01'},
        {...report, name: 'Older house', date: '2026-02-01'},
        {...report, name: 'No date', date: ''}, {...report, name: 'Future', date: '2027-01-01'},
        {...report, name: 'Expired', date: '2025-12-01'}, {...report, name: 'Zero', target:'0'},
        {...report, name: 'Invalid', target:'target 500'}],
      calls: [{...report, url:''}]
    });
    expect(result.reports.map(r => [r.broker, r.stale])).toEqual([['Broker A', false], ['Older house', true]]);
    expect(result.reports[0].url).toBe(report.url);
  });
  it('rejects wrong issuer and unverified legacy broker data', () => {
    expect(view('TEST', 'Test Industries', {name:'Other Industries'}).reports).toEqual([]);
    expect(view('TEST', 'Test Industries', {symbol:'OTHER'}).reports).toEqual([]);
    expect(view('TEST', 'Test Industries', {researchIdentityVerified:false}).reports).toEqual([]);
  });
  it('keeps research headlines separate from numerical targets', () => {
    const result = view('TEST', 'Test Industries', {notes: [], researchLinks: [
      {title:'Test Industries target price ₹500', url:'https://example.com/research', publishedAt:'2026-06-01'},
      {title:'Unsafe', url:'javascript:alert(1)', publishedAt:'2026-06-01'},
      {title:'Undated', url:'https://example.com/undated'}]});
    expect(result.reports).toEqual([]);
    expect(result.links).toHaveLength(1);
    expect(result.links[0]).not.toHaveProperty('target');
  });
});
