import {currentCompanyObservation} from './deepAnalysisCompanyResearch.js';
import {historicalValuation} from './deepAnalysisHistoricalValuation.js';
import {historicalOutlook} from './deepAnalysisHistoricalOutlook.js';
import {analystTargetView} from './deepAnalysisAnalyst.js';
import { MIN_SCORE_COVERAGE } from './deepAnalysisScoreWeights.js';
import { rankStanding } from './deepAnalysisStanding.js';

export function rankStocks(analyses) {
  const rows = analyses.map(a => {
    const {stock, plan, peers, available} = a;
    const rating = plan?.overallRating;
    const evidence = rating?.verifiedCoverage || rating;
    const score = plan?.verdict?.score;
    const verified = !available.restricted && !plan?.isSampleData && !rating?.provisional &&
      Number.isFinite(score) && evidence?.coverageRatio >= MIN_SCORE_COVERAGE;
    const standing = available.issuer ? rankStanding({stock, peers}) : null;
    const fact = standing?.comparisonRows?.[0];
    const limited = available.restricted ? available.history : plan?.isSampleData ? 'Sample data' :
      rating?.provisional ? 'Provisional · '+rating.score+'/100' :
      plan?.researchRating ? plan.researchRating.label+' · '+plan.researchRating.score+'/100' : 'Insufficient evidence';
    const model=plan?.businessType || standing?.businessType;
    const own=available.issuer ? historicalValuation(stock,model) : null;
    const dividend=available.issuer ? currentCompanyObservation(stock,'dividend_yield_pct') : null;
    const trend=available.restricted ? null : historicalOutlook({stock,...a.listing})?.trend;
    const targets=available.issuer ? analystTargetView({symbol:stock.symbol,brief:a.brief,price:available.quote?.price,
      asOf:stock.marketSession?.asOf?.slice(0,10)}) : null;
    const research = !verified && !available.restricted && !plan?.isSampleData
      ? (rating?.provisional && Number.isFinite(rating.score)
        ? {label:'Provisional',score:rating.score,breakdown:plan.ratingBreakdown}
        : plan?.researchRating) : null;
    const breakdown = verified ? plan?.ratingBreakdown : research?.breakdown;
    // Rank research scores only against the same method and set of scored factors.
    const researchGroup = !research?.limited && Number.isFinite(research?.score) && breakdown?.stages?.length
      ? JSON.stringify([breakdown.kind, breakdown.businessType,
        breakdown.stages.map(stage => stage.factors.map(f => f.id).sort())]) : null;
    return {...a,own,dividend,trend,targets, symbol:stock.symbol, standing, fact, evidence, limited,
      verifiedCoverage:plan?.verifiedCoverage || evidence,
      breakdown,researchScore:Number.isFinite(research?.score)?research.score:null,
      researchLabel:research?.label,researchGroup,researchRank:null,researchCount:0,
      score:verified ? score : null, rank:null, weight:plan?.position?.currentWeightPct,
      drawdown:available.restricted ? null : stock.maxDrawdownPct,
      volatility:available.restricted ? null : stock.annualizedVolPct};
  }).sort((a,b)=>(b.score??-1)-(a.score??-1) || a.symbol.localeCompare(b.symbol));
  rows.forEach((r,i)=>{
    if (r.score != null) r.rank = rows[i-1]?.score===r.score ? rows[i-1].rank : i+1;
  });
  const cohorts = new Map();
  for (const row of rows) {
    if (!row.researchGroup) continue;
    if (!cohorts.has(row.researchGroup)) cohorts.set(row.researchGroup, []);
    cohorts.get(row.researchGroup).push(row);
  }
  for (const cohort of cohorts.values()) {
    cohort.sort((a,b)=>b.researchScore-a.researchScore || a.symbol.localeCompare(b.symbol));
    cohort.forEach((r,i)=>{
      r.researchCount=cohort.length;
      if (cohort.length>1) r.researchRank=cohort[i-1]?.researchScore===r.researchScore ? cohort[i-1].researchRank : i+1;
      r.researchGap=cohort[0].researchScore-r.researchScore;
    });
  }
  return rows.sort((a,b)=>(b.score??-1)-(a.score??-1)
    || (a.researchGroup || '~').localeCompare(b.researchGroup || '~')
    || (a.researchGroup && a.researchGroup===b.researchGroup ? b.researchScore-a.researchScore : 0)
    || a.symbol.localeCompare(b.symbol));
}

export function fresh(timestamp, now, minutes) {
  const age = now-Date.parse(timestamp);
  return age>=0 && age<=minutes*60000;
}

export function assessPurchase(row, context) {
  const {plan:p,stock:s,available,score,volatility,drawdown}=row;
  const quote=available.quote;
  const reasons=[];
  const {now,budget,cash,base,savedAt}=context;
  if (!row.rank || !score) reasons.push(row.rank?'Zero rating':row.limited);
  if (!quote || !s.exchange || !s.isin || s.status==='SUSPENDED' || s.status==='DELISTED' || quote.exchange!==s.exchange || !fresh(quote.retrievedAt,now,30)
      || s.provenance?.origin!=='VERIFIED_MARKET' || !s.marketSession?.latestCompletedSession
      || !fresh(s.marketSession.asOf,now,60) || s.end_date!==s.marketSession.latestCompletedSession) reasons.push('Refresh verified price and history');
  if (!(volatility>0) || !Number.isFinite(drawdown) || available.restricted ||
      (s.coverage && s.coverage.basis!=='TOTAL_RETURN')) reasons.push('Risk history incomplete');
  if (!p || p.actionAdviceBlocked || p.decision?.state!=='AT_OR_BELOW_CAP' ||
      !['add','buy'].includes(p.action?.code) || p.amountRange?.kind!=='buy')
    reasons.push(p?.action?.badge || 'No purchase permission');
  const price=quote?.price;
  const zones=p?.priceZones;
  if (!(zones?.buyRangeLow>0 && price>=zones.buyRangeLow && price<=zones.buyRangeHigh) || zones.hideAdd)
    reasons.push('Outside or missing buy range');
  if (!(base>0 && cash>=0 && cash!=null && fresh(savedAt,now,30))) reasons.push('Refresh portfolio and cash');
  if (context.conflict) reasons.push('Resolve portfolio identity');
  const lot=p?.stockInput?.lotSize ?? (s.exchange==='NSE' && s.series==='EQ' ? 1 : null);
  if (!Number.isInteger(lot) || lot<1) reasons.push('Verify lot size');
  const limits={
    'Available budget':Math.min(budget,cash),
    'Position cap':Math.max(0,base*p?.decision?.cap-(context.exposure?.(row)??p?.position?.currentValue)),
    'First tranche':p?.nextSteps?.[0]?.amountMaxInr,
    'Buy limit':p?.amountRange?.maxInr,
    'Liquidity limit':s.adv20_inr*0.001,
  };
  for (const [name,value] of Object.entries(limits)) {
    if (!Number.isFinite(value) || value<=0 || value<price*lot) reasons.push(name+' insufficient');
  }
  const room=reasons.length ? 0 : Math.min(...Object.values(limits));
  return {...row,reasons,room,limits,price,lot};
}

export function chooseOne(rows) {
  const eligible=rows.filter(r=>!r.reasons.length && r.room>0).sort((a,b)=>
    b.score-a.score || b.evidence.coverageRatio-a.evidence.coverageRatio || b.drawdown-a.drawdown);
  const [first,second]=eligible;
  const tied=eligible.filter(r=>r.score===first.score && r.evidence.coverageRatio===first.evidence.coverageRatio && r.drawdown===first.drawdown);
  return {winner:tied.length===1 ? first:null,second,tied:tied.length>1?tied:[],close:!!second && first.score-second.score<=2};
}
