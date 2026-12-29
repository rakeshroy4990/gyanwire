import { buildCompanyResearch } from './deepAnalysisCompanyResearch.js';
import { buildResearchVerdicts, researchBusinessType } from './deepAnalysisResearchVerdicts.js';
import { companyMetric } from './deepAnalysisStockInput.js';
import { scoreLabel } from './deepAnalysisScoreLabel.js';
import { stockForecastHeadline, trendForecastSuppressed } from './deepAnalysisStockForecast.js';
import { businessTypeFromStock, buildCompanyScorecard } from './deepAnalysisBusinessType.js';
import { MIN_SCORE_COVERAGE } from './deepAnalysisScoreWeights.js';
import { maskPositionText } from './rupeePrivacy.js';

export function growthBand(score) {
  return score == null ? 'Insufficient data' : score >= 8 ? 'Strong' : score >= 6 ? 'Healthy' : score >= 4 ? 'Moderate' : 'Weak';
}

function evidence(check) {
  return check.hasData !== false && !['stale','missing'].includes(check.status)
    && (Number.isFinite(check.score) || check.status === 'ok');
}

function area(section, title, action) {
  const usable = section.checks.filter(evidence);
  const score = section.score;
  const direction = score >= 68 ? -1 : 1;
  const ranked = usable.filter(c => Number.isFinite(c.score)).sort((a,b)=>direction*(a.score-b.score));
  const best = ranked.find(c=>c.blocking) || ranked[0] || usable[0];
  const band = scoreLabel(score);
  return {
    id: section.id, title, label: band.band ? band.label+' · '+score+'/100' : best ? 'Partial' : 'Unavailable',
    tone: band.band ? band.tone : '', provisional: section.provisional || best?.provisional,
    reason: best ? [best.title,best.headlineValue || best.statusLabel].filter(Boolean).join(' · ') :
      section.id === 'standing' ? 'Need three comparable peers' : 'Missing current evidence',
    actionLabel: action, checks:section.checks, evidenceIds:usable.map(c=>c.id), asOf:best?.period,
    state: band.band ? 'ready' : best ? 'partial' : 'missing',
  };
}

export function buildAnalysisSummary({stock, availability, plan, growth, forecast, peers, peerStocks, peerState, dividend, hidden}) {
  if (!availability.identified) return null;
  const model = plan?.businessType || businessTypeFromStock(stock);
  const rating = plan?.overallRating?.score != null ? plan.overallRating : plan?.researchRating;
  const blocked = availability.restricted || !plan || plan.actionAdviceBlocked || plan.isSampleData;
  const research = rating && rating === plan?.researchRating;
  const verified = plan?.overallRating?.verifiedCoverage || plan?.overallRating;
  const required = Math.ceil((verified?.coverageApplicable || 0)*MIN_SCORE_COVERAGE);
  const coverage = verified?.coverageUsed || 0;
  const marketOnly = research && rating.companyScore == null;
  const hero = {
    title: blocked ? 'Research only' : maskPositionText(plan.action.title,hidden),
    label: rating?.score == null ? 'Unrated' : (rating.provisional ? 'Provisional · ' : '')+rating.label+' · '+rating.score+'/100',
    reason: availability.restricted ? availability.history : !plan ? 'Plan unavailable' :
      plan.isSampleData ? 'Practice prices only. Do not trade.' :
      marketOnly ? rating.marketChecks+' market checks · Company assessment incomplete' :
      blocked && required > coverage ? coverage+' of '+required+' required checks scored' :
      blocked ? maskPositionText(plan.action.subtitle,hidden) : plan.action.badge,
    blocked, model,
  };
  const rows = [];
  const leaders = (growth?.rows || []).filter(r=>r.primary).sort((a,b)=>b.weight-a.weight).slice(0,2);
  const top = leaders[0];
  const horizon = top?.primary.key.match(/_(\d+)y_pct$/)?.[1];
  rows.push({id:'growth', title:'Business growth', label:growth?.unsupported ? 'Unclassified or inapplicable' :
    growth?.score == null ? top ? 'Partial' : 'Unavailable' : growthBand(growth.score)+' · '+growth.score.toFixed(1)+'/10',
    reason:top ? top.label+' '+top.primary.value.toFixed(1)+'% '+(horizon ? horizon+'Y' : 'YoY')+' · '+growth.coverage+'% coverage' : 'Check company filings',
    state:growth?.unsupported ? 'unsupported' : growth?.score != null ? 'ready' : top ? 'partial' : 'missing',
    provisional:growth?.provisional, evidenceIds:leaders.map(r=>r.id), actionLabel:'Explore growth', asOf:top?.primary.period});
  const sections = new Map((plan?.ratingSections || []).map(s=>[s.id,s]));
  if (!plan && availability.issuer) {
    const asOfToday = stock.marketSession?.asOf || new Date().toISOString();
    const facts = stock.fundamentals || {};
    const fundamentals = Object.fromEntries(Object.entries(facts).filter(([key,value])=>{
      if (value == null || typeof value === 'object' || !Number.isFinite(Number(value))) return true;
      const metric = companyMetric(key,facts,asOfToday,true);
      return metric.status==='ok' && metric.source && metric.period && metric.period<=metric.asOf;
    }));
    const checks = buildCompanyScorecard({ businessType:model, fundamentals, asOfToday });
    sections.set('finance',{id:'finance',checks});
  }
  const researchAllowed=availability.issuer && !plan?.isSampleData;
  const companyResearch=researchAllowed ? buildCompanyResearch(stock,researchBusinessType(stock,model)) : {finance:[],value:[]};
  const verdicts=researchAllowed ? buildResearchVerdicts(stock,model,peerStocks) : {};
  for (const [id,title,action] of [['finance','Financial health','Inspect checks'],['value','Valuation','Check basis'],['price','Price & risk','View history'],['standing','Peer standing','Compare']]) {
    const section=sections.get(id) || {id,checks:[]};
    const row=area(section,title,action);
    if (id==='finance' && row.state==='missing' && plan?.researchRating?.companyChecks?.length) {
      const common = plan.researchRating.companyChecks;
      Object.assign(row, {state:'partial',label:'Partial',reason:common[0].title+' · '+common[0].value+'%',
        checks:[...common.map(c=>({...c,headlineValue:c.value+'%',plainMeaning:c.period+' · '+c.source})),...row.checks]});
    }
    if (['finance','value'].includes(id) && row.state==='missing') {
      const observed = section.checks.filter(c=>c.evidenceBasis==='provider_observation' && c.hasData
        && c.status==='missing' && c.score==null && c.headlineValue);
      if (observed.length) {
        const first=observed[0];
        Object.assign(row,{state:'partial',label:'Unscored',provisional:false,
          reason:id==='value' ? first.headlineValue : first.title+' · '+first.headlineValue,
          asOf:first.asOf, evidenceIds:observed.map(c=>c.id),
          actionLabel:id==='value'?'Check comparison':'Check source'});
      }
    }
    if (['finance','value'].includes(id) && companyResearch[id].length) {
      const extra=companyResearch[id];
      // Display only; the plan, score, coverage denominator and action are unchanged.
      row.checks=[...row.checks,...extra];
      if (row.state==='missing') {
        const first=extra[0];
        Object.assign(row,{state:'partial',label:'Unscored',provisional:false,
          reason:id==='finance' ? first.title+' '+first.headlineValue+' · '+first.signal : first.title+' · '+first.headlineValue,
          evidenceIds:extra.map(c=>c.id),asOf:first.asOf,
          actionLabel:id==='finance'?'Review financials':'Check comparison'});
      }
    }
    // Preserve full existing section ratings. The provisional research row is
    // not part of plan.ratingSections or overall rating calculations.
    if (verdicts[id] && section.score==null) {
      const verdict=verdicts[id];
      const duplicateIds=new Set(verdict.checks.map(c=>c.id.replace('research_scored_','research_')));
      Object.assign(row,verdict,{checks:[...verdict.checks,...row.checks.filter(c=>!duplicateIds.has(c.id))]});
    } else if (id==='finance' && researchAllowed && row.state==='partial') {
      row.method='A provisional financial-health score requires dated profitability and an applicable financial-resilience measure. Review the missing risk evidence.';
    } else if (id==='value' && researchAllowed && row.state==='partial') {
      row.method='A provisional relative valuation requires at least three distinct same-industry peers with comparable dated multiples. A multiple alone cannot establish fair value.';
      const gap=verdicts.valuationGap;
      // Report only a completed lookup's eligible count. Never present pending
      // or failed requests as proof that zero comparable peers exist.
      if (['ready','empty'].includes(peerState) && gap?.reason==='peers') {
        row.actionLabel=gap.count+'/'+gap.required+' peers · Review';
        row.method=gap.count+' eligible '+gap.metric+' peers; '+gap.required+' required. Same industry, source, fiscal period and observation day. '+row.method;
      } else if (gap?.reason==='multiple') {
        row.actionLabel='Check multiple basis';
      } else if (gap?.reason==='classification' || gap?.reason==='industry') {
        row.actionLabel='Check industry';
      }
    }
    if (id==='value' && verdicts.historical?.checks?.length) {
      const existing=new Set(row.checks.map(c=>c.id));
      row.checks=[...row.checks,...verdicts.historical.checks.filter(c=>!existing.has(c.id))];
    }
    if (id==='price') {
      const returns=sections.get('growth')?.checks.find(c=>c.id==='growth');
      if (returns) row.checks=[...row.checks,{...returns,title:'Historical share returns'}];
      if (availability.restricted) Object.assign(row,{state:'partial',label:availability.history,reason:'Price actions paused'});
    }
    if (id==='standing') {
      const comparison=section.checks.find(c=>c.id==='peerRank') || peers;
      row.comparison=comparison;
      if (comparison?.comparisonRows?.some(r=>!r.current) && row.state==='missing')
        Object.assign(row,{state:'partial',label:'Unranked',reason:'Limited common measures'});
      if (peerState==='failed' || peerState==='loading')
        Object.assign(row,{state:peerState,label:peerState==='failed'?'Request failed':'Loading',reason:'Peer data pending',actionLabel:peerState==='failed'?'Retry peers':'Details'});
    }
    rows.push(row);
  }
  const headline = stockForecastHeadline(forecast);
  const extreme = !headline && trendForecastSuppressed(forecast);
  if (forecast && !availability.inactive) rows.push({id:'outlook',title:'1-year outlook',
    label:headline?.label || (extreme?'Unreliable trend':'Unavailable'),reason:headline?.basis || (extreme?'Extreme extrapolation':forecast.analystReason==='undated'?'Undated targets':'No usable forecast'),
    state:headline?'ready':extreme?'partial':forecast.status==='error'?'failed':forecast.status==='loading'?'loading':'missing',actionLabel:extreme?'Review history':'See assumptions'});
  const rawAmount = dividend?.data?.dividendPerShare;
  const amount = typeof rawAmount==='string' && rawAmount.trim() ? Number(rawAmount) : rawAmount;
  if (dividend) rows.push({id:'dividend',title:'Dividend',label:amount!=null && Number.isFinite(amount) && amount>=0?'₹'+amount.toFixed(2)+'/share':'Unavailable',
    reason:dividend.status==='error'?'Request failed':dividend.data?.fromCache?'Saved annual payout':'Past 12 months',state:Number.isFinite(amount)&&amount>=0?'ready':dividend.status==='loading'?'loading':dividend.status==='error'?'failed':'missing',actionLabel:'Check payout'});
  return {hero,rows:rows.map(r=>({
    actionId:r.id, evidenceIds:[], asOf:null, provisional:false, ...r,
    ...(r.state==='loading' ? { label:'Loading', reason:'Checking sources' } : {}),
    ...(r.state==='failed' ? {actionLabel:r.id==='standing'?'Retry peers':'Retry'} : {}),
  }))};
}
