import {describe,it,expect} from 'vitest';
import {historicalRiskWarning,buildAnalysisAttention,analysisRowsForDisplay} from '../deepAnalysisAttention.js';
import {buildAnalysisSummary} from '../deepAnalysisSummary.js';

const row={id:'price',state:'ready',status:'positive',score:80,title:'Price & risk',label:'Strong · 80/100',
  checks:[{id:'safety',score:12,status:'ok',hasData:true}]};
const stock={symbol:'EXAMPLE',coverage:{basis:'TOTAL_RETURN',missingArchives:0},trading_days:500,
  start_date:'2024-01-01',end_date:'2026-12-24',maxDrawdownPct:-50};
const available={identified:true,issuer:false,restricted:false,inactive:false};
const input={stock,availability:available,plan:{isSampleData:false},row};
describe('historical risk separate from stock quality',()=>{
  it('flags verified severe drawdown even with a strong section score',()=>{
    expect(historicalRiskWarning(input)).toMatchObject({status:'critical',target:'price'});
    expect(row.status).toBe('positive');
    expect(historicalRiskWarning(input).reason).toContain('not a current or predicted loss');
  });
  it.each([-49.99,0,-101,NaN,null,'-84'] )('does not flag invalid or below threshold severity %s',maxDrawdownPct=>{
    expect(historicalRiskWarning({...input,stock:{...stock,maxDrawdownPct}})).toBeNull();
  });
  it.each([{coverage:{basis:'RAW_UNVERIFIED_ACTIONS',missingArchives:0}},{coverage:{basis:'TOTAL_RETURN',missingArchives:1}},
    {coverage:undefined},{trading_days:199},{start_date:'2026-12-10'}])('does not flag unavailable or insufficient history %j',override=>{
    expect(historicalRiskWarning({...input,stock:{...stock,...override}})).toBeNull();
  });
  it.each([{state:'partial'},{state:'failed'},{checks:[]},{checks:[{id:'safety',status:'stale',score:0,hasData:true}]},
    {checks:[{id:'safety',status:'ok',score:0,hasData:true,provisional:true}]}])('does not flag unreliable safety %j',override=>{
    expect(historicalRiskWarning({...input,row:{...row,...override}})).toBeNull();
  });
  it.each([{restricted:true},{inactive:true},{identified:false}])('gates by availability %j',override=>{
    expect(historicalRiskWarning({...input,availability:{...available,...override}})).toBeNull();
  });
  it('does not flag sample data',()=>expect(historicalRiskWarning({...input,plan:{isSampleData:true}})).toBeNull());
  it('preserves the summary score and priority count',()=>{
    const summary=buildAnalysisSummary({stock,availability:available,plan:{action:{title:'Test'},overallRating:{score:80,label:'Good'},
      ratingSections:[row]}});
    expect(summary.hero.status).toBe('positive');
    expect(summary.rows.find(r=>r.id==='price').status).toBe('positive');
    expect(summary.warnings).toHaveLength(1);
    expect(buildAnalysisAttention(summary.rows,{warnings:summary.warnings}).counts.critical).toBe(1);
  });
  it('counts sections once and sorts critical first, excluding information and forecasts',()=>{
    const rows=[row,{id:'growth',status:'positive',provisional:true},{id:'value',status:'mixed'},
      {id:'finance',status:'weak'},{id:'standing',status:'unknown'},{id:'outlook',status:'forecast'},{id:'dividend',status:'info'}];
    const result=buildAnalysisAttention(rows,{warnings:[historicalRiskWarning(input)]});
    expect(result.counts).toEqual({positive:1,concern:2,critical:1,informational:2,provisional:1});
    expect(result.observations.map(o=>o.status)).toEqual(['critical','weak','mixed','positive']);
    expect(buildAnalysisAttention(rows).counts.critical).toBe(0);
  });
  it('excludes loading, missing, unsupported, failed and unscored sections from investment priorities',()=>{
    const rows=['loading','missing','unsupported','failed','partial'].map(state=>({id:state,state,status:'unknown',title:state}));
    const attention=buildAnalysisAttention(rows,{positionRisk:{status:'unknown',label:'Current quote unavailable'}});
    expect(attention.counts).toEqual({positive:0,concern:0,critical:0,informational:0,provisional:0});
    expect(attention.observations).toEqual([]);
    expect(analysisRowsForDisplay(rows).map(r=>r.id)).toEqual(['loading','failed','partial']);
  });

});
