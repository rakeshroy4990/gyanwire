import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {describe,it,expect} from 'vitest';
import AnalysisSummary from '../AnalysisSummary.vue';
import {buildAnalysisSummary} from '../../../utils/deepAnalysisSummary.js';
import {analysisAvailability} from '../../../utils/deepAnalysisAvailability.js';
import {buildFinancialGrowth} from '../../../utils/deepAnalysisGrowth.js';
import {analysisFixture,baselineAsOf} from '../../../../../e2e/fixtures/deepAnalysisBaseline.js';

async function render(kind, overrides={}) {
  const stock=analysisFixture(kind);
  const input={stock,availability:analysisAvailability(stock),growth:buildFinancialGrowth({stock,asOf:baselineAsOf}),hidden:true,...overrides};
  const summary=buildAnalysisSummary(input);
  return renderToString(createSSRApp({render:()=>h(AnalysisSummary,{...input,summary,years:10,riskStyle:'balanced'})}));
}
describe('compact review',()=>{
  it.each(['partial','inactive','empty'])('03/05 preserves independently dated growth for %s',async kind=>{
    const html=await render(kind);
    expect(html).toContain('Business growth');
    expect(html).toContain('Research only');
    expect(html).not.toContain('Review plan');
    expect(html).not.toContain('<table');
    expect(html).not.toContain('aria-expanded="true"');
  });
  it('05 distinguishes requested history from the actual sample before expanding',async()=>{
    const html=await render('complete',{plan:{historyLabel:'1 month',action:{},actionAdviceBlocked:true}});
    expect(html).toContain('10Y requested');
    expect(html).toContain('1 month used');
  });
  it('05 masks the decision and keeps the next action',async()=>{
    const html=await render('complete',{plan:{action:{title:'Trim 143 shares',badge:'Reduce'},overallRating:{score:45,label:'Mixed'}}});
    expect(html).not.toContain('143');
    expect(html).toContain('Review plan');
    expect(html).toContain('Mixed · 45/100');
  });
  it('06 preserves trend basis and separates missing dates from analyst consensus',async()=>{
    const html=await render('complete',{forecast:{symbol:'S',analystReason:'undated',historical:{symbol:'S',trend:{pct:-2.5,currentPrice:100,projectedPrice:97.5}}}});
    expect(html).toContain('Trend-only projection');
    expect(html).not.toContain('Analyst consensus');
    expect(html).toContain('2.5%');
  });
  it('shows an actionable extreme-trend warning instead of a sensational projection',async()=>{
    const html=await render('complete',{forecast:{symbol:'S',status:'unavailable',historical:{symbol:'S',trendSuppressed:true}}});
    expect(html).toContain('Unreliable trend');
    expect(html).toContain('Extreme extrapolation');
    expect(html).toContain('Review history');
    expect(html).not.toContain('4214.8%');
  });
  it('06 suppresses an empty table and offers peer recovery on errors',async()=>{
    const html=await render('complete',{peerState:'failed'});
    expect(html).toContain('Retry peers');
    expect(html).not.toContain('0% peer-driven');
  });
  it('08/11 shows a partial financial result even when the legacy growth score is strong',async()=>{
    const html=await render('complete',{growth:{score:null,coverage:45,rows:[{id:'sales',weight:25,label:'Revenue',primary:{key:'revenue_yoy_pct',value:12}}]},
      plan:{actionAdviceBlocked:true,action:{},ratingSections:[{id:'growth',score:79,checks:[]}]}});
    expect(html).toContain('Partial');
    expect(html).toContain('45% coverage');
    expect(html).not.toContain('Strong');
  });
});
