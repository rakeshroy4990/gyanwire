import {describe,it,expect} from 'vitest';
import {SCORECARD_METRICS} from '../deepAnalysisBusinessType.js';
import {buildEvidenceGapAudit} from '../deepAnalysisEvidenceGaps.js';
import {buildAnalysisSummary} from '../deepAnalysisSummary.js';
import {analysisAvailability} from '../deepAnalysisAvailability.js';
const asOf='2026-12-30T11:00:00Z';
const missing=(id,title)=>({id,title,score:null,status:'missing',hasData:false});
const stock={found:true,symbol:'FIX',exchange:'BSE',marketSession:{asOf},coverage:{basis:'TOTAL_RETURN',missingArchives:0},fundamentals:{}};
describe('sector-agnostic check-gap diagnostics',()=>{
  it.each(Object.keys(SCORECARD_METRICS).filter(m=>SCORECARD_METRICS[m].length))('lists only the %s model checks',model=>{
    const checks=SCORECARD_METRICS[model].map(([id,title])=>missing(id,title));
    const plan={businessType:model,healthChecks:checks};
    const audit=buildEvidenceGapAudit({stock,plan,availability:analysisAvailability(stock)});
    expect(audit.groups[0].items.map(i=>i.id)).toEqual(checks.map(c=>c.id));
    expect(audit.groups[0].items.every(i=>i.reason==='Metric not supplied')).toBe(true);
  });
  it('distinguishes insurer filing, market and peer gaps without treating them as risk',()=>{
    const s={...stock,fundamentals:{vnb_margin_pct:14,metricEvidence:{vnb_margin_pct:{source:'YAHOO_LIVE_FUNDAMENTALS',period:'2026-09-30',retrievedAt:'2026-12-30T08:00:00Z'}}}};
    const plan={businessType:'insurer',actionAdviceBlocked:true,action:{},overallRating:{score:null,coverageUsed:1,coverageApplicable:10},
      healthChecks:[missing('premiumGrowth','Premium growth'),missing('vnbMargin','VNB margin'),missing('valuation','Valuation'),missing('trend','Trend'),missing('peerRank','Peers'),{id:'timing',score:60}]};
    const summary=buildAnalysisSummary({stock:s,plan,availability:analysisAvailability(s),peerState:'loading'});
    expect(summary.hero.coverage).toEqual({used:1,total:10});
    expect(summary.hero.reason).toContain('5 more eligible checks needed');
    expect(summary.evidenceGaps.groups.map(g=>g.id)).toEqual(['company','valuation','market','peers']);
    expect(summary.evidenceGaps.groups[0].items[1].reason).toContain('filing unverified');
    expect(summary.evidenceGaps.groups[1].items[0].title).toContain('embedded value');
    expect(summary.evidenceGaps.groups[3].items[0].reason).toBe('Peer request pending');
    expect(summary.hero.label).toBe('Evidence needed');
  });
  it('does not add corporate or peer gaps to funds',()=>{
    const plan={businessType:'fund_or_trust',healthChecks:[missing('peerRank','Peers')]};
    expect(buildEvidenceGapAudit({stock,plan,availability:analysisAvailability(stock)})).toBeNull();
  });
  it('never attributes global metadata to a field without its own evidence',()=>{
    const s={...stock,fundamentals:{premium_growth_pct:10,source:'YAHOO_LIVE_FUNDAMENTALS',as_of_date:'2026-09-30',metricEvidence:{}}};
    const plan={businessType:'insurer',healthChecks:[missing('premiumGrowth','Premium growth')]};
    expect(buildEvidenceGapAudit({stock:s,plan,availability:analysisAvailability(s)}).groups[0].items[0].reason).toBe('Source metadata missing');
  });
});
