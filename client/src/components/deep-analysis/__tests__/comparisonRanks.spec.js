import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {expect,it} from 'vitest';
import ComparisonRanks from '../ComparisonRanks.vue';
import {rankStocks} from '../../../utils/stockComparison.js';
import {buildCoreResearchRating} from '../../../utils/deepAnalysisPlan.js';

function row(symbol,score){
  const stock={symbol,exchange:'NSE',end_date:'2026-12-29',provenance:{origin:'VERIFIED_MARKET'},
    marketSession:{asOf:'2026-12-29T10:00:00Z'},trading_days:500,sma50:100};
  const checks=['growth','trend','safety','reward','timing'].map(id=>({id,title:id,score}));
  return {stock,available:{identified:true},plan:{overallRating:{score:null,summary:'Business classification is unverified.'},
    verifiedCoverage:{coverageUsed:5,coverageApplicable:5},researchRating:buildCoreResearchRating({stock,checks,businessType:'unknown',price:100}),
    actionAdviceBlocked:true}};
}
const render=rows=>renderToString(createSSRApp({render:()=>h(ComparisonRanks,{rows:rankStocks(rows),complete:true})}));
it('shows numeric rank, score, point gap, factors, exact normalized weights and full-rating limitation',async()=>{
  const html=await render([row('THERMAX',50),row('OLECTRA',58)]);
  for(const label of ['#1 OLECTRA','#2 THERMAX','Research rank 1 of 2','OLECTRA leads THERMAX by 8 points','What makes up 58/100?',
    '25.9% weight','See exact scoring calculation','Business classification is unverified','Advice paused','Full rating unavailable','Company financials and valuation are excluded'])
    expect(html).toContain(label);
});
it('does not claim rank for incompatible or single research scores',async()=>{
  const html=await render([row('ONLY',50)]);
  expect(html).toContain('No comparable rank');
  expect(html).not.toContain('#1 ONLY');
});
it('renders the comparison matrix before individual calculations, with distinct verified and research rows',async()=>{
  const a=row('FIRST',58),b=row('SECOND',50);
  const html=await render([a,b]);
  for(const label of ['Side-by-side stock scorecard','Overall score','Research score','Business growth','Financial health',
    'Valuation','Price &amp; risk','Portfolio exposure','1-year outlook','Dividend yield','Dividend / share','Annual dividend income','Final rank'])
    expect(html).toContain(label);
  expect(html.indexOf('Compare at a glance')).toBeLessThan(html.indexOf('What makes up 58/100?'));
  expect(html).toContain('scope="col"');
  expect(html).toContain('scope="row"');
  expect(html).toContain('Research rank · 2 comparable');
});
