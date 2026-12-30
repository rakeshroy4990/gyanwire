import {ratingStatus,peerStandingStatus,relativeRankStatus} from './deepAnalysisStatus.js';
import {SEVERE_DRAWDOWN_PCT} from './deepAnalysisAttention.js';
const number=Number.isFinite;
export function checkStatus(check) {
  if (!check || check.hasData===false || ['stale','missing','failed','loading'].includes(check.status)) return 'unknown';
  return ratingStatus(check.score);
}
export function checkBadgeStatus(check) {
  return check?.id==='peerRank' ? peerStandingStatus(check) : checkStatus(check);
}
export function directionStatus(value) {
  return !number(value)?'unknown':value>0?'positive':value<0?'weak':'info';
}
// Relative multiple, not intrinsic value or a signal to buy.
export function relativeMultiple(comparison) {
  if (!number(comparison?.current)||!number(comparison?.median)||comparison.current<=0||comparison.median<=0) return null;
  const diff=100*(comparison.current/comparison.median-1);
  return {status:diff>20?'weak':diff>5?'mixed':'info',label:diff>5?'Premium':diff< -5?'Discount':'Near benchmark',delta:diff};
}
export function drawdownStatus(value) {
  return !number(value)||value>0||value<-100?'unknown':value<=SEVERE_DRAWDOWN_PCT?'critical':value<=-30?'weak':value<=-15?'mixed':'info';
}
export function volatilityStatus(value) {
  return !number(value)||value<0?'unknown':value>35?'weak':value>26?'mixed':'info';
}
// The selected sample uses comparable identical total-return-adjusted closes.
// Current drawdown is the last completed close relative to the available sample peak.
export function recentDrawdown(stock) {
  if(stock?.coverage?.basis!=='TOTAL_RETURN'||stock.coverage.missingArchives!==0||
    stock?.provenance?.origin!=='VERIFIED_MARKET'||!stock.marketSession?.latestCompletedSession||
    /^DUCKDB_LAKE$/i.test(stock.source||''))return null;
  const end=stock.marketSession.latestCompletedSession;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(end))return null;
  const byDay=new Map();
  for(const row of stock.recentSeries||[]){
    const day=String(row.trade_date||'').slice(0,10),value=row.tr_adj_close;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
    if(day>end)continue;
    if(!number(value)||value<=0||byDay.has(day)&&byDay.get(day)!==value)return null;
    byDay.set(day,value);
  }
  const sorted=[...byDay].sort(([a],[b])=>a.localeCompare(b));
  if(sorted.length<2||sorted.at(-1)[0]!==end)return null;
  const peak=Math.max(...sorted.map(([,v])=>v)),latest=sorted.at(-1)[1];
  return {value:100*(latest/peak-1),start:sorted[0][0],end,sessions:sorted.length};
}
export function peerRankSummary(check) {
  if(!number(check?.score)||check.provisional||check.rankEligible===false)return null;
  const current=check.comparisonRows?.find(r=>r.current);
  const peers=(check.comparisonRows||[]).filter(r=>!r.current&&!r.relatedPeer&&number(r.peerScore)&&r.currentScore===current?.currentScore&&r.sharedMetrics>0);
  if(!number(current?.currentScore)||peers.length<3||peers.some(p=>p.sharedMetrics!==peers[0].sharedMetrics))return null;
  const panel=(current.metrics||[]).map(m=>m.id).sort().join('|');
  if(!panel||peers.some(p=>(p.metrics||[]).map(m=>m.id).sort().join('|')!==panel))return null;
  const rank=1+peers.filter(r=>r.peerScore>current.currentScore).length, total=peers.length+1;
  const top=100*rank/total;
  return {rank,total,top,status:relativeRankStatus(rank,total),tied:peers.some(p=>p.peerScore===current.currentScore),
    metrics:(current.metrics||[]).flatMap(m=>{
      if(!number(m.score))return [];
      const matched=peers.map(p=>p.metrics?.find(x=>x.id===m.id&&x.period===m.period));
      if(matched.some(x=>!number(x?.score)))return [];
      return [{label:m.label,rank:1+matched.filter(x=>x.score>m.score).length,total}];
    })};
}
