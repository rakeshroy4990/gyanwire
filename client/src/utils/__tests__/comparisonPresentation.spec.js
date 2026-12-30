import {it,expect} from 'vitest';
import {limitStatus,exposureLabel,scenarioStatus} from '../comparisonPresentation.js';
it.each([[0,'info'],[7999,'info'],[8000,'mixed'],[10000,'mixed'],[10001,'critical'],[-1,'unknown'],[NaN,'unknown']])('configured exposure %s → %s',(value,status)=>{
  expect(limitStatus(value,100000,.1)).toBe(status);
  expect(exposureLabel(status)).toBeTruthy();
});
it.each([0,-1,NaN,undefined])('invalid base %s',base=>expect(limitStatus(1000,base,.12)).toBe('unknown'));
it.each([0,-1,1.1,NaN,undefined])('invalid cap %s',cap=>expect(limitStatus(1000,10000,cap)).toBe('unknown'));
it.each([[5,'mixed'],[10,'mixed'],[20,'weak'],[30,'weak'],[50,'critical']])('explicit hypothetical market shock %s',(drop,status)=>expect(scenarioStatus('Market −'+drop+'%')).toBe(status));
it('other hypothetical scenarios use forecast status',()=>expect(scenarioStatus('Worst common month')).toBe('forecast'));
