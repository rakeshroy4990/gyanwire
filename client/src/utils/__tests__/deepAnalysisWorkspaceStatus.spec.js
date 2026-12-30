import { describe, expect, it } from 'vitest';
import { observation, observedDirection, observedInfo, filterStatus, breadthStatus, uptrendStatus, fearStatus, regimeStatus, stanceStatus, factorStatus, actionStatus, zoneStatus, taxTimingStatus, checklistStatus, sectorStatus, historicalResultStatus, forecastStatus, recordStatus } from '../deepAnalysisWorkspaceStatus.js';

describe('remaining workspace status semantics', () => {
  it.each([null, undefined, '', '  ', false, true, NaN, Infinity, [], {}, 'unknown'])('missing/invalid %s is unavailable, not zero', value => {
    expect(observation(value)).toBeNull();
    expect(observedDirection(value)).toBe('unknown');
    expect(forecastStatus(value)).toBe('unknown');
  });
  it('keeps valid zero distinct from unavailable', () => {
    expect(observation('0')).toBe(0);
    expect(observedDirection(0)).toBe('info');
    expect(observedDirection(-1)).toBe('weak');
    expect(observedDirection(1)).toBe('positive');
    expect(observedInfo(0, { min: 0 })).toBe('info');
    expect(observedInfo(-1, { min: 0 })).toBe('unknown');
  });
  it.each([[20,20,'min','positive'],[19,20,'min','mixed'],[0,0,'max','positive'],[1.01,1,'max','mixed'],[-1,1,'max','unknown'],[null,1,'max','unknown'],[20,'','min','unknown']])('filters %s against %s using %s', (value,limit,mode,status) => {
    expect(filterStatus(value,limit,mode)).toBe(status);
  });
  it('breadth requires valid nonempty counts', () => {
    expect(breadthStatus(10,1)).toBe('positive');
    expect(breadthStatus(1,10)).toBe('weak');
    expect(breadthStatus(10,10)).toBe('mixed');
    expect(breadthStatus(0,0)).toBe('unknown');
    expect(breadthStatus(null,10)).toBe('unknown');
    expect(breadthStatus(-1,10)).toBe('unknown');
  });
  it.each([[39.99,'weak'],[40,'mixed'],[55,'mixed'],[55.01,'positive'],[101,'unknown'],[-1,'unknown'],[null,'unknown']])('market breadth trend %s', (n,status)=>expect(uptrendStatus(n)).toBe(status));
  it.each([[14.99,'info'],[15,'mixed'],[21.99,'mixed'],[22,'weak'],[-1,'unknown'],[null,'unknown']])('fear index %s', (n,status)=>expect(fearStatus(n)).toBe(status));
  it('regimes and stances require a recognized code', () => {
    expect(regimeStatus('BULL_RISK_ON')).toBe('positive');
    expect(regimeStatus('CRISIS')).toBe('weak');
    expect(regimeStatus('SIDEWAYS')).toBe('mixed');
    expect(regimeStatus('mystery')).toBe('unknown');
    expect(stanceStatus('ENTER')).toBe('info');
    expect(stanceStatus('EXIT')).toBe('weak');
    expect(stanceStatus('WATCH')).toBe('mixed');
    expect(stanceStatus(null)).toBe('unknown');
  });
  it.each([[.2,'positive'],[.19,'mixed'],[-.3,'mixed'],[-.31,'weak'],[null,'unknown']])('factor %s', (v,status)=>expect(factorStatus(v)).toBe(status));
  it('actions are information or review rather than instructions marked green', () => {
    const plan={action:{code:'buy'}};
    expect(actionStatus(plan)).toBe('info');
    expect(actionStatus(plan,true)).toBe('unknown');
    expect(actionStatus({...plan,isSampleData:true})).toBe('unknown');
    expect(actionStatus({...plan,actionAdviceBlocked:true})).toBe('unknown');
    expect(actionStatus({action:{code:'trim'}})).toBe('mixed');
    expect(actionStatus({action:{code:'sell'}})).toBe('weak');
  });
  it('price zones are hypothetical, not current quotes', ()=>{
    expect(zoneStatus('current',100)).toBe('info');
    expect(zoneStatus('add',100)).toBe('forecast');
    expect(zoneStatus('review',100)).toBe('mixed');
    expect(zoneStatus('hold',null)).toBe('unknown');
    expect(zoneStatus('add',0)).toBe('unknown');
  });
  it('tax timing is not an intrinsic stock-quality signal', ()=>{
    expect(taxTimingStatus('Short-term')).toBe('mixed');
    expect(taxTimingStatus('Long-term')).toBe('info');
    expect(taxTimingStatus('Holding period unknown')).toBe('unknown');
    expect(taxTimingStatus('Long-term',true)).toBe('unknown');
  });
  it('checklist does not assert critical risk without validated evidence', ()=>{
    expect(checklistStatus({triggered:true,kind:'configured-cap'})).toBe('weak');
    expect(checklistStatus({triggered:true,kind:'liquidity'})).toBe('mixed');
    expect(checklistStatus({triggered:false,kind:'rating-risk'})).toBe('unknown');
  });
  it('sectors require at least three stocks and numeric evidence', ()=>{
    const bucket={stock_count:3,avg_total_return_pct:5,avg_ann_vol_pct:40};
    expect(sectorStatus(bucket)).toBe('positive');
    expect(sectorStatus({...bucket,stock_count:2})).toBe('unknown');
    expect(sectorStatus({...bucket,avg_total_return_pct:null})).toBe('unknown');
    expect(sectorStatus(bucket,'avg_ann_vol_pct')).toBe('weak');
  });
  it('backtest evidence cannot imply a verified critical risk and simulations are projections', ()=>{
    expect(historicalResultStatus(10)).toBe('positive');
    expect(historicalResultStatus(-10)).toBe('weak');
    expect(historicalResultStatus(10,{demo:true})).toBe('forecast');
    expect(historicalResultStatus(-80,{drawdown:true})).toBe('weak');
    expect(historicalResultStatus(10,{drawdown:true})).toBe('unknown');
    expect(historicalResultStatus(null)).toBe('unknown');
    expect(forecastStatus(0)).toBe('forecast');
    expect(forecastStatus(-10,true)).toBe('unknown');
  });
  it('record hashes indicate presence, not verification', ()=>{
    expect(recordStatus('abc')).toBe('info');
    expect(recordStatus(' ')).toBe('unknown');
    expect(recordStatus(null)).toBe('unknown');
  });
});
