import { buildCompanyResearch, currentMarketContext } from './deepAnalysisCompanyResearch.js';
import { buildResearchVerdicts, researchBusinessType } from './deepAnalysisResearchVerdicts.js';
import { companyMetric } from './deepAnalysisStockInput.js';
import { analysisStatus, ratingStatus } from './deepAnalysisStatus.js';
import { historicalRiskWarning } from './deepAnalysisAttention.js';
import { buildPositionRisk } from './deepAnalysisPositionRisk.js';
import { scoreLabel } from './deepAnalysisScoreLabel.js';
import { stockForecastHeadline, trendForecastSuppressed, analystForecastReason } from './deepAnalysisStockForecast.js';
import { businessTypeFromStock, buildCompanyScorecard } from './deepAnalysisBusinessType.js';
import { MIN_SCORE_COVERAGE } from './deepAnalysisScoreWeights.js';
import { buildPortfolioImpact, dividendProviderSymbol } from './deepAnalysisPortfolioImpact.js';
import { limitedHealth, limitedValuation, limitedStanding } from './deepAnalysisLimitedResearch.js';
import { comparableTaxonomy, samePeerIndustry } from './deepAnalysisTaxonomy.js';
import { buildPeerUniverse } from './deepAnalysisPeerUniverse.js';
import { buildEvidenceGapAudit } from './deepAnalysisEvidenceGaps.js';
import { maskPositionText } from './rupeePrivacy.js';
import { outlookRating, dividendYieldRating, trailingDividendYield, summarySectionRating } from './deepAnalysisSectionRatings.js';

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
    id: section.id, title, score, label: band.band ? band.label+' · '+score+'/100' : best ? 'Partial' : 'Unavailable',
    tone: band.band ? band.tone : '', provisional: section.provisional || best?.provisional,
    reason: best ? [best.title,best.headlineValue || best.statusLabel].filter(Boolean).join(' · ') :
      section.id === 'standing' ? 'Need three comparable peers' : 'Missing current evidence',
    actionLabel: action, checks:section.checks, evidenceIds:usable.map(c=>c.id), asOf:best?.period,
    state: band.band ? 'ready' : best ? 'partial' : 'missing',
  };
}

export function buildAnalysisSummary({stock, availability, plan, growth, forecast, peers, peerStocks, peerState, dividend, hidden, holding, portfolio, researchAsOf}) {
  if (!availability.identified) return null;
  const model = plan?.businessType || businessTypeFromStock(stock);
  const rating = plan?.overallRating?.score != null ? plan.overallRating : plan?.researchRating;
  // A section or provisional research score is not enough evidence for a
  // personalized action. Keep the verdict research-only until the overall
  // rating is usable.
  const blocked = availability.restricted || !plan || plan.actionAdviceBlocked || plan.isSampleData || rating?.limited;
  const research = rating && rating === plan?.researchRating;
  const verified = plan?.overallRating?.verifiedCoverage || plan?.overallRating;
  const required = Math.ceil((verified?.coverageApplicable || 0)*MIN_SCORE_COVERAGE);
  const coverage = verified?.coverageUsed || 0;
  const marketOnly = research && rating.companyScore == null;
  const hero = {
    title: blocked ? 'Research only' : maskPositionText(plan.action.title,hidden),
    label: rating?.score == null ? 'Evidence needed' : (rating.provisional && !/^Provisional\b/i.test(rating.label) ? 'Provisional · ' : '')+rating.label+' · '+rating.score+'/100',
    reason: availability.restricted ? availability.history : !plan ? 'Plan unavailable' :
      plan.isSampleData ? 'Practice prices only. Do not trade.' :
      rating?.limited ? rating.summary + ' · Not an overall rating' :
      marketOnly ? rating.marketChecks+' market checks · Company assessment incomplete' :
      blocked && required > coverage ? (required-coverage)+' more eligible checks needed to reach the rating coverage threshold' :
      blocked ? maskPositionText(plan.action.subtitle,hidden) : plan.action.badge,
    blocked, model, status:rating?.limited?'info':ratingStatus(rating?.score), provisional:Boolean(rating?.provisional),
    coverage: verified?.coverageApplicable > 0 && Number.isFinite(verified?.coverageUsed) ? {used:verified.coverageUsed,total:verified.coverageApplicable} : null,
  };
  const evidenceGaps = buildEvidenceGapAudit({stock,plan,availability,peerState});
  const rows = [];
  const leaders = (growth?.rows || []).filter(r=>r.primary).sort((a,b)=>b.weight-a.weight).slice(0,2);
  const top = leaders[0];
  const horizon = top?.primary.key.match(/_(\d+)y_pct$/)?.[1];
  rows.push({id:'growth', score:growth?.score, title:'Business growth', label:growth?.unsupported ? 'Unclassified or inapplicable' :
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
  const researchAllowed=availability.issuer && !availability.inactive && !plan?.isSampleData;
  const researchModel=researchBusinessType(stock,model==='unknown'?businessTypeFromStock(stock):model);
  // Peer requests may finish after the initial stock snapshot. Only the live
  // research view uses the later observation cutoff; the action plan is unchanged.
  const researchStock=stock?.marketSession?.asOf && Date.parse(researchAsOf)>Date.parse(stock.marketSession.asOf)
    ? {...stock,marketSession:{...stock.marketSession,asOf:researchAsOf}} : stock;
  const companyResearch=researchAllowed ? buildCompanyResearch(researchStock,researchModel) : {finance:[],value:[]};
  const verdicts=researchAllowed ? buildResearchVerdicts(researchStock,researchModel,peerStocks) : {};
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
        Object.assign(row,{state:'partial',label:id==='value'?'Multiple observed':'Financial evidence',provisional:false,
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
        Object.assign(row,{state:'partial',label:id==='value'?'Multiple observed':'Financial evidence',provisional:false,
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
        if (stock.peerClassification) {
          const direct=(peerStocks || []).filter(p=>!p.relatedPeer && p.peerClassification?.group===stock.peerClassification.group
            && p.peerClassification?.industry===stock.peerClassification.industry && p.isin!==stock.isin);
          const directCount=new Set(direct.map(p=>p.isin).filter(Boolean)).size;
          if (directCount>0 && directCount<gap.required) {
            row.label='Limited peers';
            row.actionLabel=`${directCount} direct · Review`;
          }
        }
        if (gap.partialCheck) {
          row.label='Peer comparison';
          row.reason=gap.partialCheck.headlineValue+' · limited comparability';
          row.actionLabel='Compare direct peers';
          row.checks=[gap.partialCheck,...row.checks];
        }
        row.method=gap.count+' eligible '+gap.metric+' peers; '+gap.required+' required. Same industry, source, fiscal period and observation day. '+row.method;
      } else if (gap?.reason==='multiple') {
        row.actionLabel=researchModel==='insurer'?'Review P/EV basis':'Check multiple basis';
        if (researchModel==='insurer' && row.state==='partial') row.method='P/EV (price to embedded value) is needed for the insurer valuation rating. P/B is shown as context only.';
      } else if (gap?.reason==='classification' || gap?.reason==='industry') {
        row.actionLabel='Check industry';
      }
    }
    if (researchAllowed && section.score==null && !verdicts[id] && ['finance','value'].includes(id)) {
      const fallback=id==='finance' ? limitedHealth(researchStock,researchModel) : limitedValuation(researchStock,researchModel,['ready','empty'].includes(peerState)?verdicts.valuationGap?.partialCheck:null);
      if (fallback) {
        const ids=new Set(fallback.checks.map(c=>c.id));
        Object.assign(row,fallback,{checks:[...fallback.checks,...row.checks.filter(c=>!ids.has(c.id))]});
      }
    }
    if (id==='value' && verdicts.historical?.checks?.length) {
      const existing=new Set(row.checks.map(c=>c.id));
      row.checks=[...row.checks,...verdicts.historical.checks.filter(c=>!existing.has(c.id))];
    }
    if (id==='price') {
      const shortRisk=section.checks.find(c=>c.id==='safety' && c.hasData && c.score==null && c.statusLabel?.includes('Short-window'));
      if (shortRisk) {
        const timing=section.checks.find(c=>c.id==='timing' && Number.isFinite(c.score) && evidence(c));
        Object.assign(row,{state:'partial',label:'Limited history',tone:'',provisional:false,score:null,
          reason:shortRisk.headlineValue+(timing?' · Timing '+timing.score+'/100':''),
          method:'Short-window risk observations are not a long-term safety rating.'+(timing?' The timing score describes RSI only.':'')});
      }
      const returns=sections.get('growth')?.checks.find(c=>c.id==='growth');
      if (returns) row.checks=[...row.checks,{...returns,title:'Historical share returns'}];
      if (availability.restricted) Object.assign(row,{state:'partial',score:null,tone:'',provisional:false,label:availability.history,reason:'Price actions paused'});
    }
    if (id==='standing') {
      const comparison=section.checks.find(c=>c.id==='peerRank') || peers;
      row.comparison=comparison;
      if (comparison?.score!=null) Object.assign(row,{state:'ready',score:comparison.score,label:comparison.statusLabel || row.label,
        tone:scoreLabel(comparison.score).tone,reason:`${comparison.score}/100 comparable business quality`,actionLabel:'Compare'});
      if (comparison?.comparisonRows?.some(r=>!r.current) && row.state==='missing')
        Object.assign(row,{state:'partial',label:'Peer evidence only',reason:comparison.peerClassification ? `${comparison.directCount} direct · ${comparison.relatedCount} related · No rank` : 'No common scoring panel'});
      if (researchAllowed && section.score==null && comparison?.score==null && peerState!=='loading' && peerState!=='failed') {
        const fallback=limitedStanding(researchStock,peerStocks,researchModel,researchStock?.marketSession?.asOf);
        if (fallback) Object.assign(row,fallback);
        else if (['ready','empty'].includes(peerState)) {
          const tax=comparableTaxonomy(researchStock);
          const direct=(peerStocks||[]).filter(p=>!p.relatedPeer && !p.referenceOnly && !p.isSampleData &&
            tax && samePeerIndustry(researchStock,p));
          Object.assign(row,{state:'partial',label:!tax?'Industry not identified':direct.length?'No shared evidence':'No direct peers found',reason:!tax?'A verified industry is needed to compare similar businesses':
            direct.length?`${new Set(direct.map(p=>p.isin||p.symbol)).size} same-industry candidate(s) · no matching dated metric`: 'No eligible same-industry peers returned by available sources',
            actionLabel:'Compare evidence'});
        }
      }
      if (['ready','empty'].includes(peerState)) {
        const universe=buildPeerUniverse(researchStock,peerStocks,researchStock?.marketSession?.asOf||researchAsOf);
        if(universe) {
          row.comparison={...row.comparison,peerUniverse:universe};
          if(universe.directCount>0) {
            const included=row.comparison?.peerCount;
            if ((row.state==='ready'||row.comparison?.researchComparable) && Number.isInteger(included) && included<=universe.directCount)
              row.reason=included+' of '+universe.directCount+' identified peers compared · '+row.reason;
            else if (row.state!=='ready' && !row.comparison?.researchComparable) {
              row.label=universe.availableCount?'No shared evidence':'Peer metrics pending or missing';
              row.reason=universe.directCount+' identified · '+universe.availableCount+' with current metrics · No common scoring panel';
              row.actionLabel='View industry peers';
            }
          } else if (row.state!=='ready' && !row.comparison?.researchComparable && universe.rows[0]?.dataAvailable) {
            const metrics=Object.values(universe.rows[0].metrics).slice(0,3);
            row.reason+=' · '+metrics.map(m=>m.label+' '+Number(m.value.toFixed(2))+m.unit).join(' · ');
            row.actionLabel='View company metrics';
          }
          if(universe.relatedCount || universe.candidateCount) {
            row.reason+=' · '+[universe.relatedCount?universe.relatedCount+' related benchmark(s)':null,universe.candidateCount?universe.candidateCount+' unverified industry candidate(s)':null].filter(Boolean).join(' · ');
            if(!universe.directCount) row.actionLabel='View peer context';
          }
        }
      }
      if ((peerState==='failed' || peerState==='loading') && comparison?.score==null && !row.comparison?.researchComparable)
        Object.assign(row,{state:peerState,label:peerState==='failed'?'Request failed':'Loading',reason:peerState==='failed'?'Peer source request failed':'Peer data pending',actionLabel:peerState==='failed'?'Retry peers':'Details'});
    }
    rows.push(row);
  }
  const headline = stockForecastHeadline(forecast);
  const extreme = !headline && trendForecastSuppressed(forecast);
  if (forecast && !availability.inactive) rows.push({id:'outlook',title:'1-year outlook',
    label:headline?.label || (extreme?'Unreliable trend':'Unavailable'),reason:headline ? (forecast.status==='ready' ? headline.basis : headline.basis+' · '+analystForecastReason(forecast)) : (extreme?'Extreme extrapolation':({undated:'Undated targets',stale:'Stale analyst targets',future:'Future-dated targets',low_coverage:'Fewer than three analysts',invalid:'Invalid analyst targets',missing_target:'No published analyst targets'})[forecast.analystReason] || 'No usable forecast'),
    state:headline?'ready':extreme?'partial':forecast.status==='error'?'failed':forecast.status==='loading'?'loading':'missing',actionLabel:extreme?'Review history':'See assumptions',
    sectionRating: researchAllowed && (!availability.restricted || forecast.status==='ready') ? outlookRating(forecast) : null});
  const rawAmount = dividend?.data?.dividendPerShare;
  const amount = typeof rawAmount==='string' && rawAmount.trim() ? Number(rawAmount) : rawAmount;
  const payoutAvailable = Number.isFinite(amount) && amount>=0;
  const yieldObservation = researchAllowed ? currentMarketContext(stock,'dividend_yield_pct') : null;
  const yieldAvailable = yieldObservation && yieldObservation.value>=0 && yieldObservation.value<=100;
  if (dividend || researchAllowed) {
    const pending=dividend?.status==='loading';
    const fallback=!payoutAvailable && !pending && yieldAvailable;
    const price=availability.quote?.price ?? null;
    const expectedListing=dividendProviderSymbol(stock);
    const matchedQuote=expectedListing && dividend?.data?.providerSymbol===expectedListing;
    const trailingYield=matchedQuote ? trailingDividendYield(dividend,price) : null;
    const providerYield=!pending && yieldAvailable ? yieldObservation.value : null;
    const sectionRating=researchAllowed ? dividendYieldRating(trailingYield ?? providerYield,trailingYield==null) : null;
    if(sectionRating) sectionRating.method=(trailingYield!=null ? `Trailing yield ${trailingYield.toFixed(2)}% at current price. ` : `Provider yield ${providerYield.toFixed(2)}% · annual payout unverified. `)+sectionRating.method;
    rows.push({id:'dividend',title:'Dividend',label:payoutAvailable?'₹'+amount.toFixed(2)+'/share':fallback?yieldObservation.value.toFixed(2)+'% yield':'Unavailable',
      reason:payoutAvailable?(dividend.data?.fromCache?'Saved annual payout':'Past 12 months')+(trailingYield!=null?' · '+trailingYield.toFixed(2)+'% yield':providerYield!=null?' · '+providerYield.toFixed(2)+'% provider yield':''):fallback?'Provider yield · payout unverified':dividend?.status==='error'?'Request failed':'No verified annual payout',
      state:payoutAvailable?'ready':pending?'loading':fallback?'partial':dividend?.status==='error'?'failed':'missing',actionLabel:'Check payout',
      dividendObservation:fallback?yieldObservation:null,asOf:fallback?yieldObservation.asOf:null,sectionRating,
    });
  }
  const impact = buildPortfolioImpact({stock,availability,plan,growth,forecast,dividend,peerStocks,hidden,holding,portfolio});
  const finalRows=rows.map(r=>({
    portfolioImpact:impact?.rows[r.id],
    actionId:r.id, evidenceIds:[], asOf:null, provisional:false, ...r,
    status:analysisStatus(r),
    sectionRating:plan?.isSampleData || availability.inactive ? null :
      ['dividend','outlook'].includes(r.id) ? r.sectionRating : summarySectionRating({...r,status:analysisStatus(r)}),
    sectionRank:!plan?.isSampleData && !availability.inactive && r.id==='growth' && Number.isInteger(growth?.rank) && growth.rank>0 && growth.ranking?.length>=growth.rank
      ? `${growth.ranking.some(p=>!p.current && Number.isFinite(p.score) && p.score===growth.rankScore)?'Tied ':''}#${growth.rank} of ${growth.ranking.length} comparable growth companies` : null,
    ...(r.state==='loading' ? { label:'Loading', reason:'Checking sources' } : {}),
    ...(r.state==='failed' ? {actionLabel:r.id==='standing'?'Retry peers':'Retry'} : {}),
  }));
  const risk=historicalRiskWarning({stock,availability,plan,row:finalRows.find(r=>r.id==='price')});
  const positionRisk=buildPositionRisk({stock,availability,holding,plan,hidden,portfolio});
  return {hero,evidenceGaps,impact,rows:finalRows,warnings:risk?[risk]:[],positionRisk};
}
