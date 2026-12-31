// Display-only rules. The drawdown threshold matches the comparison matrix.
// Historical loss, company quality and current portfolio exposure remain distinct.
export const SEVERE_DRAWDOWN_PCT = -50;
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function historicalRiskWarning({stock, availability, plan, row}) {
  if (!availability?.identified || availability.restricted || availability.inactive ||
    plan?.isSampleData || row?.id !== 'price' || row.state !== 'ready') return null;
  const safety = row.checks?.find(c=>c.id==='safety');
  const drawdown=stock?.maxDrawdownPct;
  // Require the model's safety check, verified adjusted coverage and its
  // minimum history window. A raw or short sample cannot trigger critical.
  if (stock?.coverage?.basis !== 'TOTAL_RETURN' || stock.coverage.missingArchives !== 0 ||
    !finite(stock.trading_days) || stock.trading_days < 200 ||
    !(Date.parse(stock.end_date)-Date.parse(stock.start_date)>=350*86400000) ||
    safety?.status !== 'ok' || safety.hasData!==true || safety.provisional ||
    !finite(safety.score) || !finite(drawdown) || drawdown < -100 || drawdown > SEVERE_DRAWDOWN_PCT) return null;
  return {
    id:'historical-drawdown', status:'critical', target:'price',
    title:'Severe historical decline',
    reason:`Maximum observed drawdown −${Math.abs(drawdown).toFixed(1)}% · ${stock.trading_days.toLocaleString('en-IN')} trading sessions. Historical risk, not a current or predicted loss.`,
  };
}

// Missing and inapplicable sections contain no usable section evidence. Keep
// partial evidence and actionable failures; loading can resolve in place.
export function analysisRowsForDisplay(rows=[]) {
  return rows.filter(row=>!['missing','unsupported'].includes(row.state));
}

export function buildAnalysisAttention(rows=[], {warnings=[],positionRisk}={}) {
  const counts={positive:0,concern:0,critical:0,informational:0,provisional:0};
  const observations=[];
  const byTarget=new Map(warnings.map(w=>[w.target,w]));
  for (const row of analysisRowsForDisplay(rows)) {
    if (row.provisional && row.status!=='unknown') counts.provisional++;
    const warning=byTarget.get(row.id);
    if (warning) {
      counts.critical++;
      observations.push(warning);
      continue;
    }
    const status=row.status;
    if (status==='positive') counts.positive++;
    else if (status==='weak'||status==='mixed') counts.concern++;
    else if (status==='critical') counts.critical++;
    // Unknown means no defensible conclusion, not a problem the investor can fix.
    else if (status==='unknown') continue;
    else {counts.informational++;continue;}
    observations.push({id:row.id,target:row.id,status,title:row.title,
      reason:[row.label,row.reason].filter(Boolean).join(' · '),provisional:row.provisional});
  }
  if (positionRisk && !positionRisk.hidden) {
    const {status,label,weight,cap,excess}=positionRisk;
    if (status==='critical'||status==='mixed') {
      counts[status==='critical'?'critical':'concern']++;
      observations.unshift({id:'portfolio-exposure',target:'portfolio-risk',status,title:'Portfolio exposure',
        reason:weight==null?label:`${weight} of portfolio · ${cap} configured limit${status==='critical'?' · Excess '+excess:''}`});
    } else if (status!=='unknown') counts.informational++;
  }
  const order={critical:0,weak:1,mixed:2,positive:3};
  observations.sort((a,b)=>(order[a.status]??5)-(order[b.status]??5));
  return {counts,observations};
}
