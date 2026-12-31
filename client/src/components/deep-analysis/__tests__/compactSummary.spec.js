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

it('shows position impacts on usable compact rows without empty sections and masks private figures',async()=>{
  const stock=analysisFixture('complete');
  const holding={quantity:123,averagePrice:100,weightPct:7.4};
  const dividend={status:'ready',data:{providerSymbol:`${stock.symbol}.NS`,dividendBasis:'TRAILING_365_DAY_EVENTS',dividendPerShare:5,windowStart:'2025-12-29',windowEnd:'2026-12-29'}};
  const props={holding,dividend,forecast:{symbol:stock.symbol,status:'ready',risePct:15,dateBasis:'consensus'},growth:null,hidden:false};
  const html=await render('complete',props);
  expect(html).toContain('Held 123 shares');
  expect(html).toContain('Annual run-rate');
  expect(html).toContain('₹615');
  expect(html).toContain('Yield on cost 5.00%');
  expect(html.match(/class="position-impact"/g)).toHaveLength(3);
  expect(html).not.toContain('aria-controls="analysis-price"');
  const masked=await render('complete',{...props,hidden:true});
  expect(masked).not.toContain('Held 123 shares');
  expect(masked).not.toContain('₹615');
  expect(masked).toContain('Yield on cost ••••%');
});

it('renders the final state, not a stale rating tone, in the actual summary',async()=>{
  const html=await render('complete',{growth:{score:6.3,coverage:67,rows:[],provisional:true},
    plan:{actionAdviceBlocked:true, action:{},overallRating:{score:50,label:'Mixed'},ratingSections:[
      {id:'finance',score:80,checks:[]},{id:'value',score:55,checks:[]},
      {id:'price',score:44,checks:[]},{id:'standing',score:90,checks:[]},
    ]},peerState:'failed'});
  expect(html).toMatch(/data-da-status="mixed"[^>]*>.*Mixed · 50\/100/);
  expect(html).toMatch(/data-da-status="positive" data-provisional="true"[^>]*>.*Provisional · Healthy · 6.3\/10/);
  expect(html).toMatch(/data-da-status="unknown"[^>]*>.*Request failed/);
});

it('colours a verified last-place peer rank separately from strong absolute business quality',async()=>{
  const check={id:'peerRank',score:79,rankEligible:true,hasData:true,status:'ok',rankPosition:4,peerCount:3,statusLabel:'#4 of 4 same-type companies'};
  const stock=analysisFixture('complete');
  const plan={actionAdviceBlocked:true,action:{},ratingSections:[{id:'standing',score:79,checks:[check]}]};
  const summary=buildAnalysisSummary({stock,availability:analysisAvailability(stock),plan,hidden:true,peerState:'ready'});
  expect(summary.rows.find(r=>r.id==='standing')).toMatchObject({score:79,status:'weak',label:'#4 of 4 same-type companies'});
  const html=await render('complete',{plan,peerState:'ready'});
  expect(html).toMatch(/data-da-status="weak"[^>]*>.*#4 of 4 same-type companies/);
  expect(html).toContain('79/100 comparable business quality');
});


it('shows actionable gap groups for a thin insurer while preserving an unrated verdict',async()=>{
  const stock={...analysisFixture('complete'),symbol:'FIX-INSURER',fundamentals:{}};
  const plan={businessType:'insurer',actionAdviceBlocked:true,action:{},overallRating:{score:null,coverageUsed:1,coverageApplicable:10},
    healthChecks:[{id:'premiumGrowth',title:'Premium growth',score:null,hasData:false},{id:'valuation',title:'Valuation',score:null,hasData:false}]};
  const input={stock,availability:analysisAvailability(stock),plan};
  const summary=buildAnalysisSummary(input);
  const html=await renderToString(createSSRApp({render:()=>h(AnalysisSummary,{...input,summary,years:10})}));
  expect(html).toContain('1 of 10 applicable checks scored');
  expect(html).toContain('Evidence gaps: Company metrics · Valuation');
  expect(html).toContain('Premium growth</strong> — Metric not supplied');
  expect(html).toContain('Price / embedded value (P/EV)');
  expect(html).toContain('Missing evidence is not a negative rating');
});

it('shows existing observations alongside outlook, dividend, growth and peer section ratings',async()=>{
  const stock=analysisFixture('complete');
  const check={id:'peerRank',score:79,rankEligible:true,hasData:true,status:'ok',rankPosition:4,peerCount:3,statusLabel:'#4 of 4 same-type companies'};
  const plan={actionAdviceBlocked:true,action:{},ratingSections:[{id:'standing',score:79,checks:[check]}]};
  const html=await render('complete',{
    availability:{...analysisAvailability(stock),quote:{price:100,tradedAt:'2026-12-29T10:00:00Z'}},
    plan,growth:{score:6.3,coverage:67,rows:[],rank:2,ranking:[{}, {}, {}, {}]},
    forecast:{symbol:stock.symbol,status:'ready',risePct:10,dateBasis:'consensus'},
    dividend:{status:'ready',data:{providerSymbol:stock.symbol+'.NS',dividendBasis:'TRAILING_365_DAY_EVENTS',dividendPerShare:2}},
  });
  expect(html).toContain('6.3/10');
  expect(html).toContain('63/100 · Rating');
  expect(html).toContain('#2 of 4 comparable growth companies');
  expect(html).toContain('#4 of 4 same-type companies');
  expect(html).toContain('79/100 · Peer quality');
  expect(html).toContain('+10.0%');
  expect(html).toContain('Provisional · 75/100 · Outlook');
  expect(html).toContain('₹2.00/share');
  expect(html).toContain('65/100 · Moderate');
  expect(html).toContain('2.00% yield');
});
