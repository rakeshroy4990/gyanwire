import { buildAnalysisSummary } from './deepAnalysisSummary.js';
import { buildFinancialGrowth } from './deepAnalysisGrowth.js';
import { ratingStatus } from './deepAnalysisStatus.js';
import { drawdownStatus, volatilityStatus, checkStatus } from './deepAnalysisDetailStatus.js';
import { weightForCheck } from './deepAnalysisScoreWeights.js';
import { buildPositionRisk } from './deepAnalysisPositionRisk.js';
import { dividendProviderSymbol } from './deepAnalysisPortfolioImpact.js';
import { stockForecastView, stockForecastHeadline, analystForecastReason } from './deepAnalysisStockForecast.js';
import { historicalOutlook } from './deepAnalysisHistoricalOutlook.js';

const missing=(detail='Insufficient evidence')=>({label:'Unavailable',status:'unknown',detail});
const cell=(label,status='info',detail='',provisional=false)=>({label,status,detail,provisional});
const isNumber=n=>Number.isFinite(n);
const validScore=n=>isNumber(n)&&n>=0&&n<=100;
const scoreCell=(score,detail='',provisional=false,status=ratingStatus(score))=>validScore(score)
  ? cell(`${Math.round(score)}/100`,status,detail,provisional) : missing(detail);
const fmt=n=>n.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=n=>`${n.toFixed(2)}%`;
const numeric=n=>n==null || typeof n==='boolean' || String(n).trim()==='' ? null : Number(n);

// Match the existing ranking gate. Explain the missing score without
// replacing it with a research score or lowering the evidence threshold.
function overallUnavailable(r) {
  if (r.available?.restricted || r.available?.inactive) return r.available.history || 'Listing or market history unavailable';
  if (r.plan?.isSampleData) return 'Sample data cannot receive a verified rating';
  if (r.plan?.businessType==='unknown') return 'Business classification unverified · company checks incomplete';
  const rating=r.plan?.overallRating;
  if (rating?.provisional) return 'Provider-based score only · filing verification incomplete';
  const coverage=r.verifiedCoverage || r.plan?.verifiedCoverage || rating?.verifiedCoverage || rating;
  if (coverage?.coverageApplicable>0 && Number.isFinite(coverage.coverageUsed)) {
    return `${coverage.coverageUsed}/${coverage.coverageApplicable} verified checks · ${rating?.summary || 'Insufficient evidence for verified rating'}`;
  }
  return rating?.summary || 'Full company rating unavailable';
}

// Use the same configured profile concentration rule as single-stock analysis.
function exposure(r,hidden,conflict){
  if(hidden) return cell('Values hidden','unknown','Portfolio values hidden');
  if(conflict || r.available?.restricted || r.plan?.isSampleData) return missing('Portfolio or listing evidence unavailable');
  if(!r.held && !r.plan?.position?.owned && r.portfolio?.totalValue>0 && r.available?.identified)
    return cell('Not held','info');
  const risk=buildPositionRisk({stock:r.stock,availability:r.available,holding:r.holding,portfolio:r.portfolio,plan:r.plan});
  if(!risk || risk.status==='unknown') return missing('Verified holding, quote and configured limit required');
  return cell(risk.label,risk.status,`${risk.weight} of portfolio · ${risk.cap} configured cap`);
}

// Public market evidence only. A short, raw or restricted sample must not
// manufacture a critical warning. Match the expanded single-stock card.
export function comparisonMarketRisk(r,summary){
  const scoped=summary?.rows.find(s=>s.id==='price')?.state==='ready' &&
    r.stock?.coverage?.basis==='TOTAL_RETURN' && r.stock.coverage.missingArchives===0 &&
    !r.available?.restricted && !r.plan?.isSampleData;
  const severe=summary?.warnings?.some(w=>w.target==='price');
  const drawdown=scoped?drawdownStatus(r.drawdown):'unknown';
  const volatility=scoped?volatilityStatus(r.volatility):'unknown';
  return {
    drawdown:drawdown==='unknown'?missing('Verified adjusted history required'):
      cell(pct(r.drawdown),drawdown==='critical'&&!severe?'weak':drawdown,
        severe?'Severe verified historical decline':isNumber(r.stock?.trading_days)?`Observed over ${r.stock.trading_days.toLocaleString('en-IN')} sessions`:'Historical maximum drawdown'),
    volatility:volatility==='unknown'?missing('Verified adjusted history required'):cell(pct(r.volatility),volatility,'Annualized volatility'),
    severe:Boolean(severe),
  };
}

function bestComparable(cells,complete){
  if(!complete || cells.length<2 || cells.some(c=>!c.basis || !isNumber(c.comparableValue) || c.provisional || c.status==='unknown') ||
    !cells.every(c=>c.basis===cells[0].basis))return cells;
  const best=Math.max(...cells.map(c=>c.comparableValue));
  if(cells.every(c=>c.comparableValue===best))return cells;
  return cells.map(c=>c.comparableValue===best?{...c,best:true}:c);
}

function dividends(r,quote,hidden,conflict){
  const data=quote?.data;
  const expected=dividendProviderSymbol(r.stock);
  const dps=numeric(data?.dividendPerShare);
  const trailing=quote?.status==='ready' && expected && data?.providerSymbol===expected
    && data?.dividendBasis==='TRAILING_365_DAY_EVENTS' && isNumber(dps) && dps>=0;
  const price=r.available?.quote?.price;
  const provider=r.dividend;
  const providerYield=isNumber(provider?.value) && provider.value>=0 && provider.value<=100;
  const loading=quote?.status==='loading';
  const absent=loading?'Checking annual payout':quote?.status==='error'?'Annual payout request failed':'No listing-matched payout';
  const blank=missing(absent);
  if(r.available?.inactive || r.plan?.isSampleData || !r.available?.issuer) return {yield:missing(),payout:missing(),income:missing()};
  const period=data?.windowStart&&data?.windowEnd?`${data.windowStart} to ${data.windowEnd}`:'Trailing 365-day events';
  const yieldCell=trailing && !data.fromCache && price>0 ? cell(pct(dps/price*100),'info','Trailing payout ÷ current price')
    : providerYield ? cell(pct(provider.value),'info','Provider yield · payout unverified'+(provider.asOf?' · '+provider.asOf.slice(0,10):'')) : blank;
  const payout=trailing?cell('₹'+fmt(dps),'info',period+(data.fromCache?' · Saved payout':'')):blank;
  let income=missing('Holding or payout unavailable');
  const position=r.plan?.position;
  const holding=r.holding;
  const matched=holding && r.stock.symbol===holding.symbol && r.stock.exchange===holding.exchange &&
    (!(r.stock.isin || holding.isin) || r.stock.isin===holding.isin) && position?.shares===holding.quantity;
  if(hidden) income=cell('••••','unknown','Portfolio values hidden');
  else if(conflict) income=missing('Portfolio identity conflict');
  else if(position?.owned && position.shares>0 && matched){
    if(trailing) income=cell('₹'+fmt(dps*position.shares),dps>0&&!data.fromCache?'positive':'info',r.simulated?'Trailing payout × simulated shares':'Trailing payout × held shares');
    else if(providerYield && price>0 && !loading) income=cell('₹'+fmt(price*position.shares*provider.value/100),'info','Indicative · provider yield');
    else income=blank;
  } else if(!r.held && position && !position.owned) income=cell('Not held','info');
  return {yield:yieldCell,payout,income};
}

export function comparisonScorecard(rows,{complete=false,hidden=false,conflict=false,dividendQuotes}={}){
  const columns=rows.map(r=>{
    const allowed=!r.plan?.isSampleData && !r.available?.inactive && r.available?.identified;
    const growth=allowed && r.available?.issuer?buildFinancialGrowth({stock:r.stock,peers:r.peers}):null;
    const summary=allowed && r.available?.identified ? buildAnalysisSummary({
      stock:r.stock,availability:r.available,plan:r.plan,peerStocks:r.peers,peerState:'ready',
      peers:r.standing,growth,hidden,
    }) : null;
    const risk=comparisonMarketRisk(r,summary);
    const areas=new Map(summary?.rows.map(s=>[s.id,s]) || []);
    const section=id=>{
      const s=areas.get(id);
      if(!s) return missing();
      // The badge describes relative standing; the absolute score stays in the detail.
      if(id==='standing' && s.comparison && s.state==='ready') return cell(s.label||'No verified peer rank',s.status,s.reason,Boolean(s.provisional));
      const value=id==='growth' && isNumber(s.score)?s.score*10:s.score;
      if((s.state==='ready' || s.state==='partial' && s.provisional) && validScore(value)) {
        const detail=s.provisional && ['finance','value'].includes(id) && s.state==='partial'
          ? ['Limited screen',s.label?.split(' · ')[0],s.reason].filter(Boolean).join(' · ') : s.reason;
        const result=scoreCell(value,detail,Boolean(s.provisional),s.status);
        if(id==='price'&&risk.severe)result.detail+=' · See severe historical decline below';
        // Best-in-row is descriptive, only when all selected stocks have a
        // common scored panel and matching model/period. Never promote a risk.
        if(!s.provisional && s.state==='ready' && ['growth','finance','value','price'].includes(id) && !(id==='price'&&risk.severe)){
          const checks=id==='growth'?(growth?.rows||[]).filter(x=>isNumber(x.score)&&x.primary)
            .map(x=>[x.id,x.primary.key,x.primary.period,x.weight]):
            (r.plan?.ratingSections?.find(x=>x.id===id)?.checks||[]).filter(c=>checkStatus(c)!=='unknown')
              .map(c=>[c.id,c.period,weightForCheck(r.plan?.businessType,c.id),c.provisional]);
          if(checks.length && (id==='growth'||r.plan?.businessType && r.plan.businessType!=='unknown') && checks.every(c=>c[0]&&c[1]&&c[2]!=null&&(id==='growth'?c[3]>0:!c[3]))){
            result.basis=JSON.stringify([id,id==='growth'?growth.type:r.plan?.businessType,checks.sort((a,b)=>a[0].localeCompare(b[0]))]);
            result.comparableValue=value;
          }
        }
        return result;
      }
      return cell(s.label||'Unavailable',s.provisional?'info':'unknown',s.reason,Boolean(s.provisional));
    };
    const div=dividends(r,dividendQuotes?.get(r.stock),hidden,conflict);
    const forecastView=allowed && r.available?.issuer ? {
      ...stockForecastView({symbol:r.symbol,brief:r.brief,price:r.available.quote?.price,plan:r.plan,
        asOf:r.stock.marketSession?.asOf?.slice(0,10)}),
      historical:r.available.restricted?null:historicalOutlook({stock:r.stock,symbol:r.symbol,...r.listing}),
    } : null;
    const forecast=stockForecastHeadline(forecastView);
    return {
      overall:allowed && !r.available.restricted && validScore(r.score)?scoreCell(r.score,'Verified overall'):missing(overallUnavailable(r)),
      research:allowed && !r.available.restricted && validScore(r.researchScore)?scoreCell(r.researchScore,r.researchLabel+' · separate score basis',true):missing('No separate research rating'),
      growth:section('growth'),finance:section('finance'),value:section('value'),price:section('price'),standing:section('standing'),
      drawdown:risk.drawdown,volatility:risk.volatility,
      exposure:exposure(r,hidden,conflict),outlook:forecast?cell(forecast.label,'forecast',forecast.basis+(forecastView.status==='ready'?'':' · '+analystForecastReason(forecastView))):missing('No eligible target or trend projection'),
      yield:div.yield,payout:div.payout,income:div.income,
      rank:!complete?cell('Pending','unknown'):!allowed||r.available.restricted?cell('Not comparable','unknown','No common eligible rating basis'):r.rank?cell('#'+r.rank,'info','Verified rank'):r.researchRank
        ?cell('#'+r.researchRank,'info',`Research rank · ${r.researchCount} comparable`):cell('Not comparable','unknown','No common eligible rating basis'),
    };
  });
  const definitions=[
    ['overall','Overall score'],['research','Research score'],['growth','Business growth'],['finance','Financial health'],
    ['value','Valuation'],['price','Price & risk'],['standing','Peer standing'],['drawdown','Max drawdown'],['volatility','Volatility'],
    ['exposure','Portfolio exposure'],['outlook','1-year outlook'],['yield','Dividend yield'],['payout','Dividend / share'],['income','Annual dividend income'],['rank','Final rank'],
  ];
  return definitions.filter(([id])=>id!=='research'||rows.some(r=>validScore(r.researchScore)))
    .map(([id,label])=>({id,label,cells:bestComparable(columns.map(c=>c[id]),complete)}));
}
