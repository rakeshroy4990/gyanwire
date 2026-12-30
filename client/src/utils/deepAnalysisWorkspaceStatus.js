// Presentation-only signals. An empty observation is never a numeric zero.
import { directionStatus, volatilityStatus, drawdownStatus } from './deepAnalysisDetailStatus.js';
import { ratingStatus } from './deepAnalysisStatus.js';

export const observation = raw => {
  if (raw == null || typeof raw === 'boolean' || !['string','number'].includes(typeof raw) || String(raw).trim()==='') return null;
  const n=Number(raw);
  return Number.isFinite(n)?n:null;
};
export const observedDirection = value => directionStatus(observation(value));
export function observedInfo(value,{min=-Infinity,max=Infinity}={}) {
  const n=observation(value);
  return n!=null&&n>=min&&n<=max?'info':'unknown';
}
export function filterStatus(value,limit,mode='min') {
  const n=observation(value), target=observation(limit);
  if(n==null||target==null||(mode==='max'&&(n<0||target<0)))return 'unknown';
  return (mode==='max'?n<=target:n>=target)?'positive':'mixed';
}
export function breadthStatus(up,down) {
  const a=observation(up),b=observation(down);
  return a==null||b==null||a<0||b<0||a+b===0?'unknown':a>b?'positive':a<b?'weak':'mixed';
}
export function uptrendStatus(value) {
  const n=observation(value);
  return n==null||n<0||n>100?'unknown':n>55?'positive':n<40?'weak':'mixed';
}
export function fearStatus(value) {
  const n=observation(value);
  return n==null||n<0?'unknown':n<15?'info':n<22?'mixed':'weak';
}
export function regimeStatus(code) {
  return {BULL_RISK_ON:'positive',BEAR_RISK_OFF:'weak',CRISIS:'weak',MIXED:'mixed',SIDEWAYS:'mixed',SIDEWAYS_MIXED:'mixed',NEUTRAL:'mixed'}[String(code||'').toUpperCase()]||'unknown';
}
export function stanceStatus(code) {
  return {ENTER:'info',HOLD:'info',WATCH:'mixed',EXIT:'weak'}[String(code||'').toUpperCase()]||'unknown';
}
export function factorStatus(value) {
  const n=observation(value);
  return n==null?'unknown':n>=.2?'positive':n>=-.3?'mixed':'weak';
}
export function actionStatus(plan,hidden=false) {
  if(hidden||!plan||plan.isSampleData||plan.actionAdviceBlocked)return 'unknown';
  return {buy:'info',add:'info',hold:'info',buy_wait_dip:'mixed',trim:'mixed',avoid:'weak',sell:'weak'}[plan.action?.code]||'unknown';
}
export function zoneStatus(kind,value) {
  if(observation(value)==null||Number(value)<=0)return 'unknown';
  return {current:'info',review:'mixed',add:'forecast',hold:'forecast',valuation:'mixed'}[kind]||'unknown';
}
export function taxTimingStatus(label,hidden=false) {
  if(hidden||!label||/unknown|not available|unavailable/i.test(label))return 'unknown';
  return /^short-term|^mixed/i.test(label)?'mixed':'info';
}
export function checklistStatus(item) {
  if(!item?.triggered)return 'unknown';
  // These checks are existing warnings, not validated critical triggers.
  return item.kind==='configured-cap'?'weak':item.kind==='rating-risk'?'weak':'mixed';
}
export function sectorStatus(bucket,field='avg_total_return_pct') {
  if((observation(bucket?.stock_count)??0)<3)return 'unknown';
  const v=observation(bucket?.[field]);
  return field==='avg_ann_vol_pct'?volatilityStatus(v):observedDirection(v);
}
export function historicalResultStatus(value,{demo=false,drawdown=false}={}) {
  const n=observation(value);
  if(n==null)return 'unknown';
  if(drawdown){
    const status=drawdownStatus(n);
    return status==='critical'?'weak':status;
  }
  return demo?'forecast':directionStatus(n);
}
export function forecastStatus(value,hidden=false){
  return hidden||observation(value)==null?'unknown':'forecast';
}
export function recordStatus(hash) {
  // Presence of a hash is not verification of its integrity.
  return typeof hash==='string'&&hash.trim()?'info':'unknown';
}
export {ratingStatus,volatilityStatus};
