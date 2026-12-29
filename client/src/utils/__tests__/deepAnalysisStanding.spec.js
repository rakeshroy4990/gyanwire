import { describe, expect, it } from 'vitest';
import { rankStanding } from '../deepAnalysisStanding.js';

const stock = (symbol, sales, sector = 'Chemicals', industry = 'Specialty Chemicals') => ({
  symbol, found: true,
  fundamentals: { source: 'TEST_FIXTURE', as_of_date: '2026-09-30', sector, industry, revenue_yoy_pct: sales },
});
const asOfToday = '2026-12-26';

describe('same-sector standing', () => {
  it('returns current plus 3 strongest comparable peers, independently of ordering and duplicates', () => {
    const result = rankStanding({ stock: stock('SELF', 15), asOfToday, peers: [
      stock('LOW', 2), stock('HIGH', 40), stock('MEDIUM', 20), stock('THIRD', 10),
      stock('HIGH', 40), stock('SELF', 90), stock('OTHER', 90, 'Pharmaceuticals', 'Drug Manufacturers'),
      stock('WRONGINDUSTRY', 90, 'Chemicals', 'Agricultural Inputs'),
    ] });
    expect(result.comparisonRows.map(row => row.symbol)).toEqual(['SELF', 'HIGH', 'MEDIUM', 'THIRD']);
    expect(result.peerCount).toBe(3);
    expect(result.rankPosition).toBe(3);
    expect(result.score).toBe(result.comparisonRows[0].currentScore);
    expect(result.comparisonRows[1]).toMatchObject({ sharedMetrics: 1, peerScore: expect.any(Number), currentScore: expect.any(Number) });
  });

  it('retains current and three reference peers from the master when metrics are unavailable', () => {
    const result = rankStanding({ stock: { symbol: 'HDFCBANK', found: true, sector: 'Banks' }, peers: ['ICICIBANK','KOTAKBANK','AXISBANK'].map(symbol => ({symbol,sector:'Banks',referenceOnly:true})), asOfToday });
    expect(result.comparisonRows.map(row => row.symbol)).toEqual(['HDFCBANK', 'ICICIBANK', 'KOTAKBANK', 'AXISBANK']);
    expect(result.score).toBeNull();
    expect(result.comparisonRows.slice(1).every(row => row.referenceOnly && row.peerScore == null)).toBe(true);
  });

  it('keeps an unmatched stock visible without inventing peers or a rank', () => {
    const result = rankStanding({ stock: { symbol: 'UNMATCHED', found: true }, peers: [stock('OTHER', 30)], asOfToday });
    expect(result.comparisonRows).toEqual([{ symbol: 'UNMATCHED', current: true }]);
    expect(result.score).toBeNull();
  });

  it('includes same-sector companies with missing or stale metrics but never scores them', () => {
    const stale = stock('STALE', 50);
    stale.fundamentals.as_of_date = '2025-01-01';
    const result = rankStanding({ stock: stock('SELF', 15), peers: [stale, stock('NO_METRIC', null)], asOfToday });
    expect(result.comparisonRows).toHaveLength(3);
    expect(result.peerCount).toBe(0);
    expect(result.score).toBeNull();
  });
  it('does not invent bank comparators without a master result', () => {
    const result = rankStanding({ stock: stock('NEWBANK', 15, 'Financial Services', 'Banks - Regional'), asOfToday });
    expect(result.comparisonRows.map(row => row.symbol)).toEqual(['NEWBANK']);
    expect(result.score).toBeNull();
  });

  it('withholds scores for unpublished and future peer data in a dated market snapshot', () => {
    const current = { ...stock('SELF', 15), marketSession: { asOf: '2026-12-26T06:30:00Z' } };
    current.fundamentals.metricEvidence = { revenue_yoy_pct: { source: 'TEST_FIXTURE', period: '2026-09-30', publishedAt: '2026-11-01' } };
    const published = stock('PUBLISHED', 40);
    published.fundamentals.metricEvidence = { revenue_yoy_pct: { source: 'TEST_FIXTURE', period: '2026-09-30', publishedAt: '2026-11-01' } };
    const future = stock('FUTURE', 50);
    future.fundamentals.metricEvidence = { revenue_yoy_pct: { source: 'TEST_FIXTURE', period: '2026-09-30', publishedAt: '2027-01-01' } };
    const result = rankStanding({ stock: current, peers: [published, future, stock('UNDATED', 50)], asOfToday });
    expect(result.comparisonRows[1]).toMatchObject({ symbol: 'PUBLISHED', peerScore: expect.any(Number) });
    expect(result.comparisonRows.slice(2).every(row => row.peerScore === null)).toBe(true);
    expect(result.score).toBeNull();
    delete current.fundamentals.metricEvidence;
    expect(rankStanding({stock:current,peers:[published]}).comparisonRows[1].peerScore).toBeNull();
  });

  it('uses verified issuer classification to exclude software peers and separate related businesses', () => {
    const cls = (industry) => ({ group:'Financial infrastructure',industry,model:'market_services',sourceUrl:'https://example.com/issuer' });
    const entry = (symbol,isin,industry,sales) => ({
      ...stock(symbol,sales,'Technology','Information Technology Services'),isin,peerClassification:cls(industry),
    });
    const current=entry('REG','INE111A01012','Registrar & transfer agency',15);
    const direct=entry('OTHERREG','INE222A01012','Registrar & transfer agency',20);
    const related=entry('DEP','INE333A01012','Securities depository',99);
    const second=entry('DEP2','INE444A01012','Securities depository',98);
    const result=rankStanding({stock:current,peers:[stock('SOFTWARE',100,'Technology','Information Technology Services'),related,second,direct,
      {...direct,symbol:'DUPLICATE'}],asOfToday});
    expect(result.comparisonRows.map(r=>r.symbol)).toEqual(['REG','OTHERREG','DEP','DEP2']);
    expect(result).toMatchObject({score:null,peerCount:1,directCount:1,relatedCount:2,sector:'Financial infrastructure'});
    expect(result.comparisonRows[2]).toMatchObject({relatedPeer:true,valuationGapPct:null});
  });
});
