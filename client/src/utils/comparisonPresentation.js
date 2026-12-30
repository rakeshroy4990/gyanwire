// Presentation-only statuses for the comparison simulation, never order logic.
export function limitStatus(value,base,cap){
  if(!Number.isFinite(value)||value<0||!Number.isFinite(base)||base<=0||
    !Number.isFinite(cap)||cap<=0||cap>1)return 'unknown';
  const weight=value/base;
  return weight>cap+1e-9?'critical':weight+1e-9>=cap*.8?'mixed':'info';
}
export function exposureLabel(status){
  return {critical:'Above limit',mixed:'Approaching limit',info:'Within limit',unknown:'Limit unavailable'}[status]||'Limit unavailable';
}
export function scenarioStatus(label){
  const match=/^Market −(\d+)%$/.exec(label||'');
  const drop=match?Number(match[1]):null;
  return drop==null?'forecast':drop>=50?'critical':drop>=20?'weak':'mixed';
}
