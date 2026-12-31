import { ratingEvidence } from '../../../../e2e/fixtures/ratingEvidence.js';
import { describe, expect, it } from 'vitest';
import { ratedCandidates } from '../useRatedCandidates.js';
import { matchDirectoryHolding, sectorExposure } from '../usePortfolioDirectory.js';

describe('portfolio research candidates', () => {
  it('does not pad thirteen scenario slots, and filters invalid, held and duplicate rows', () => {
    const results = [
      {symbol:'ABC',overallRating:75},{symbol:'abc',overallRating:90},
      {symbol:'HELD',overallRating:99},{symbol:'WEAK',overallRating:70},
      {symbol:'UNKNOWN',overallRating:null},{symbol:'INVALID',overallRating:101},
      {symbol:'DEF',overallRating:71},
    ].map(row => ({...row,ratingEvidence:ratingEvidence(row.symbol)}));
    results.push({symbol:'PROVISIONAL',overallRating:99,ratingEvidence:ratingEvidence('PROVISIONAL',{fundamentals:{}})},{symbol:'NOEVIDENCE',overallRating:99});
    expect(ratedCandidates({results}, ['held.NS'], 13).map(row => [row.symbol,row.overallRating])).toEqual([['abc',90],['DEF',71]]);
    expect(ratedCandidates(null, [], 13)).toEqual([]);
  });
  it('handles empty verified results without substituting candidates', () => {
    expect(ratedCandidates({results:[]}, [], 13)).toEqual([]);
  });
});
describe('portfolio directory identity', () => {
  const nse = {symbol:'A',exchange:'NSE',isin:'INE1',sector:'Energy'};
  const bse = {symbol:'A',exchange:'BSE',isin:'INE2',sector:'Technology'};
  it('matches the actual exchange and ISIN, not the first ticker match', () => {
    expect(matchDirectoryHolding({symbol:'A',exchange:'BSE',isin:'INE2'}, [nse,bse])).toEqual(bse);
    expect(matchDirectoryHolding({symbol:'A',exchange:'BSE',isin:'INE1'}, [nse,bse])).toBeNull();
    expect(matchDirectoryHolding({symbol:'A'}, [nse,bse])).toBeNull();
  });
});

it('includes all priced holdings in sector exposure and excludes missing prices explicitly', () => {
  const rows = Array.from({ length: 42 }, (_, i) => ({symbol:'S'+i,exchange:'NSE',value:i===41?null:100}));
  const directory = [{symbol:'S0',exchange:'NSE',isin:'INE1',sector:'Technology'}];
  const result = sectorExposure(rows,directory);
  expect(result.groups.find(group=>group.name==='Unclassified').amount).toBe(4000);
  expect(result.coverage).toBeCloseTo(1/41);
  expect(result.unpriced).toBe(1);
  expect(matchDirectoryHolding({symbol:'A'}, [{symbol:'A',exchange:'NSE'},{symbol:'A',exchange:'BSE'}])).toBeNull();
});
